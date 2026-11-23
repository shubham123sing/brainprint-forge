import fs from 'fs';
import path from 'path';
import { normalise, quoteAppearsIn, keywords, storageToText, adfToText } from '../src/core/text.js';
import { parseJsonLoose, callJson } from '../src/core/json.js';
import { validateExtraction, buildExtractMessages, quizAnswerMessage } from '../src/core/beliefs.js';
import { selectEvidence, pickLeastKnownProbe } from '../src/core/evidence.js';
import { accuracyStats, majorityStance, makeFolds, crossValidate, accuracyLine } from '../src/core/accuracy.js';
import { validatePredictions, filterIds } from '../src/core/predict.js';
import { validatePanelAnswer, validateSynthesis } from '../src/core/panel.js';
import { panelToStorage, panelToAdf, riskToAdf } from '../src/core/format.js';

describe('quote check', () => {
  const msg = 'Show me the run-rate. I approve things when I can see what “year two” costs.';
  test('exact substring passes', () => expect(quoteAppearsIn('I approve things when I can see', msg)).toBe(true));
  test('quote/dash/case/whitespace normalised', () => {
    expect(quoteAppearsIn('show me the run–rate.', msg)).toBe(true);
    expect(quoteAppearsIn('see what "year two"   costs', msg)).toBe(true);
  });
  test('paraphrase fails', () => expect(quoteAppearsIn('I approve when I know the year-two cost', msg)).toBe(false));
  test('too short fails', () => expect(quoteAppearsIn('I', msg)).toBe(false));
  test('normalise collapses whitespace', () => expect(normalise('  A\n\tB ')).toBe('a b'));
});

describe('extraction validation', () => {
  const msg = 'Recurring SaaS is where budgets quietly die. I like pilots.';
  test('keeps verified, drops fabricated quotes', () => {
    const raw = {
      beliefs: [
        { statement: 'Recurring SaaS is low risk', topic: 'Budget', stance: 'disagree', strength: 3, quote: 'Recurring SaaS is where budgets quietly die' },
        { statement: 'Pilots are good', topic: 'budget', stance: 'agree', strength: 9, quote: 'I really love pilots' },
        { statement: 'Bad stance', topic: 'x', stance: 'maybe', quote: 'I like pilots' },
      ],
      style: { tone: 'dry', signature_phrases: ['a', 'b'] },
    };
    const { kept, dropped, style } = validateExtraction(raw, msg);
    expect(kept).toHaveLength(1);
    expect(kept[0].topic).toBe('budget');
    expect(dropped).toBe(1);
    expect(style.tone).toBe('dry');
  });
  test('strength is clamped to 1-3', () => {
    const { kept } = validateExtraction([{ statement: 's', stance: 'agree', strength: 7, quote: 'I like pilots' }], msg);
    expect(kept[0].strength).toBe(2);
  });
  test('prompt includes message and quote rule', () => {
    const m = buildExtractMessages('hello world', { name: 'Finance approver' });
    expect(m[1].content).toContain('hello world');
    expect(m[0].content).toMatch(/character-for-character/);
  });
  test('quiz answer message', () => {
    expect(quizAnswerMessage('X is good', 'agree', '')).toBe('Answered "agree" to: X is good');
    expect(quizAnswerMessage('X', 'agree', ' because ')).toBe('because');
  });
});

describe('json parsing', () => {
  test('parses fenced and prose-wrapped json', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Sure! {"a":{"b":"}"}} trailing')).toEqual({ a: { b: '}' } });
    expect(parseJsonLoose('nope')).toBeUndefined();
  });
  test('callJson retries once then succeeds', async () => {
    const replies = ['not json', '{"ok":true}'];
    const seen = [];
    const fake = async (msgs) => {
      seen.push(msgs.length);
      return replies.shift();
    };
    const { value, attempts } = await callJson(fake, [{ role: 'user', content: 'x' }]);
    expect(value).toEqual({ ok: true });
    expect(attempts).toBe(2);
    expect(seen).toEqual([1, 3]);
  });
  test('callJson throws after two failures', async () => {
    await expect(callJson(async () => 'bad', [{ role: 'user', content: 'x' }])).rejects.toThrow(/valid JSON/);
  });
});

describe('citation filtering', () => {
  test('filterIds keeps only supplied ids, de-duplicated', () => {
    expect(filterIds(['a', 'zzz', 'a', 'b'], new Set(['a', 'b']))).toEqual(['a', 'b']);
    expect(filterIds('a', new Set(['a']))).toEqual([]);
  });
  test('panel answer drops invented citations and bad reactions', () => {
    const v = validatePanelAnswer(
      { reaction: 'furious', says: 'Show me the run-rate.', concerns: ['cost', '', 'x', 'y', 'z'], cited_belief_ids: ['b1', 'invented'] },
      ['b1', 'b2']
    );
    expect(v.reaction).toBe('neutral');
    expect(v.cited_belief_ids).toEqual(['b1']);
    expect(v.concerns).toHaveLength(4);
  });
  test('panel answer without says is rejected', () => {
    expect(() => validatePanelAnswer({ reaction: 'positive' }, [])).toThrow();
  });
  test('synthesis filters names and ids', () => {
    const s = validateSynthesis(
      {
        agreements: ['pilot first'],
        conflicts: [{ between: ['Finance approver', 'Ghost'], about: 'scope', positions: 'x' }],
        joint_solution: 'Do a pilot',
        risks: [{ title: 'Cost overrun', why: 'SaaS', brains: ['Finance approver'], cited_belief_ids: ['b1', 'nope'] }],
      },
      ['Finance approver'],
      ['b1']
    );
    expect(s.conflicts[0].between).toEqual(['Finance approver']);
    expect(s.risks[0].cited_belief_ids).toEqual(['b1']);
  });
  test('predictions keep known probes and supplied ids only', () => {
    const p = validatePredictions(
      { predictions: [{ probe_id: 'p1', stance: 'Agree', used_belief_ids: ['b1', 'x'] }, { probe_id: 'p9', stance: 'agree' }] },
      [{ probe_id: 'p1' }],
      ['b1']
    );
    expect(p).toEqual([{ probe_id: 'p1', stance: 'agree', used_belief_ids: ['b1'] }]);
  });
});

describe('baseline and accuracy', () => {
  const c = (p, a) => ({ predicted_stance: p, actual_stance: a });
  test('majority with tie -> agree', () => {
    expect(majorityStance(['disagree', 'agree'])).toBe('agree');
    expect(majorityStance(['disagree', 'disagree', 'agree'])).toBe('disagree');
    expect(majorityStance([])).toBe('agree');
  });
  test('stats and weak flag', () => {
    const s = accuracyStats([c('agree', 'agree'), c('disagree', 'disagree'), c('agree', 'disagree'), c('agree', 'agree'), c('neutral', 'neutral')]);
    expect(s.checks).toBe(5);
    expect(s.accuracy).toBeCloseTo(0.8);
    expect(s.baseline).toBeCloseTo(0.4);
    expect(s.weak).toBe(false);
  });
  test('weak when few checks or not above baseline', () => {
    expect(accuracyStats([c('agree', 'agree')]).weak).toBe(true);
    const flat = Array.from({ length: 6 }, () => c('agree', 'agree'));
    const s = accuracyStats(flat);
    expect(s.accuracy).toBe(1);
    expect(s.baseline).toBe(1);
    expect(s.weak).toBe(true);
    expect(accuracyLine(s)).toMatch(/weak/);
  });
  test('pending checks ignored', () => {
    expect(accuracyStats([{ predicted_stance: 'agree', actual_stance: null }]).checks).toBe(0);
  });
});

describe('cross-validation', () => {
  test('folds are disjoint and cover everything', () => {
    const f = makeFolds([1, 2, 3, 4, 5, 6, 7, 8, 9], 4);
    expect(f.flat().sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(f).toHaveLength(4);
  });
  test('held-out beliefs are excluded and baseline uses training majority', async () => {
    const answers = ['agree', 'agree', 'agree', 'disagree', 'agree', 'disagree', 'agree', 'agree'].map((s, i) => ({
      probe_id: `p${i}`,
      statement: `s${i}`,
      actual_stance: s,
      belief_id: `b${i}`,
    }));
    const excludedSeen = [];
    const oracle = async (heldOut, exclude) => {
      excludedSeen.push([...exclude]);
      for (const a of heldOut) expect(exclude.has(a.belief_id)).toBe(true);
      return heldOut.map((a) => ({ probe_id: a.probe_id, stance: a.actual_stance, used_belief_ids: [] }));
    };
    const r = await crossValidate(answers, oracle, 4);
    expect(r.n).toBe(8);
    expect(r.accuracy).toBe(1);
    expect(r.baseline).toBeCloseTo(6 / 8);
    expect(excludedSeen).toHaveLength(4);
  });
  test('missing predictions fall back to training majority', async () => {
    const answers = [0, 1, 2, 3].map((i) => ({ probe_id: `p${i}`, actual_stance: 'agree', belief_id: `b${i}` }));
    const r = await crossValidate(answers, async () => [], 2);
    expect(r.accuracy).toBe(1);
  });
});

describe('evidence selection', () => {
  const beliefs = [
    { id: 'b1', topic: 'budget', statement: 'Recurring SaaS costs are risky', quote: 'SaaS is where budgets die', strength: 3, stance: 'disagree' },
    { id: 'b2', topic: 'security', statement: 'SSO is mandatory', quote: 'SSO everywhere', strength: 3, stance: 'agree' },
    { id: 'b3', topic: 'budget', statement: 'Pilots are worth paying for', quote: 'paid pilot', strength: 1, stance: 'agree' },
    { id: 'b4', topic: 'people', statement: 'Hire after revenue', quote: 'not on a forecast', strength: 2, stance: 'disagree', status: 'retired' },
  ];
  test('keyword matches first, retired and excluded skipped, filled to k', () => {
    const e = selectEvidence(beliefs, 'What will the SaaS budget cost be?', 3, new Set(['b3']));
    expect(e.map((b) => b.id)).toEqual(['b1', 'b2']);
  });
  test('least-known probe', () => {
    const probes = [
      { id: 'p1', topic: 'budget', statement: 'SaaS budgets matter' },
      { id: 'p2', topic: 'legal', statement: 'Terms need legal review' },
    ];
    expect(pickLeastKnownProbe(probes, beliefs, []).id).toBe('p2');
    expect(pickLeastKnownProbe(probes, beliefs, ['p2']).id).toBe('p1');
    expect(pickLeastKnownProbe(probes, beliefs, ['p1', 'p2'])).toBeUndefined();
  });
  test('keywords stems and drops stopwords', () => {
    expect(keywords('The budgets and the budgeting')).toEqual(['budget']);
  });
});

describe('text extraction', () => {
  test('storage to text', () => {
    expect(storageToText('<h1>Title</h1><p>A &amp; B&nbsp;c</p>')).toBe('Title\n A & B c');
  });
  test('adf to text', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] };
    expect(adfToText(doc).trim()).toBe('Hello');
  });
});

describe('formatting', () => {
  const result = {
    panel: { id: 'x', question: 'Q <b>', synthesis: { agreements: ['a'], conflicts: [], joint_solution: 'j', questions_for_real_stakeholders: ['q?'], risks: [] } },
    responses: [{ brain_name: 'Finance approver', reaction: 'skeptical', says: 'Show me <the> run-rate', concerns: ['c'], would_do: 'w', citations: [{ quote: 'q1' }], accuracy: null }],
  };
  test('storage escapes html and carries the rehearsal label', () => {
    const html = panelToStorage(result);
    expect(html).toContain('Rehearsal, not a substitute for asking the real people.');
    expect(html).toContain('&lt;the&gt;');
    expect(html).not.toContain('<the>');
  });
  test('adf has label and no empty text nodes', () => {
    const adf = JSON.stringify(panelToAdf(result));
    expect(adf).toContain('Rehearsal, not a substitute');
    expect(adf).not.toContain('"text":""');
    const r = riskToAdf({ title: 't', why: 'w', brains: [] }, [{ brain_name: 'F', quote: 'q' }], 'EP-1', 'p');
    expect(JSON.stringify(r)).toContain('EP-1');
  });
});

describe('bundled data', () => {
  const dir = path.join(__dirname, '..', 'data');
  const probes = JSON.parse(fs.readFileSync(path.join(dir, 'probes.json'), 'utf8'));
  test('36 unique probes', () => {
    expect(probes).toHaveLength(36);
    expect(new Set(probes.map((p) => p.id)).size).toBe(36);
  });
  const files = fs.readdirSync(path.join(dir, 'examples'));
  test('four example brains', () => expect(files).toHaveLength(4));
  test.each(files)('%s: every belief quote is verbatim in its message, answers reference real probes', (f) => {
    const ex = JSON.parse(fs.readFileSync(path.join(dir, 'examples', f), 'utf8'));
    expect(ex.name.length).toBeLessThanOrEqual(40);
    for (const b of ex.beliefs) expect(quoteAppearsIn(b.quote, ex.messages[b.message])).toBe(true);
    const ids = new Set(probes.map((p) => p.id));
    for (const a of ex.answers) {
      expect(ids.has(a.probe)).toBe(true);
      expect(['agree', 'neutral', 'disagree']).toContain(a.stance);
    }
    expect(new Set(ex.answers.map((a) => a.probe)).size).toBe(ex.answers.length);
  });
});

describe('id aliases', () => {
  const { makeAliases, aliasBeliefs } = require('../src/core/evidence.js');
  test('round-trips and drops unknown aliases', () => {
    const a = makeAliases(['uuid-1', 'uuid-2', 'uuid-1']);
    expect(a.aliases).toEqual(['B1', 'B2']);
    expect(a.alias('uuid-2')).toBe('B2');
    expect(a.toReal(['b2', 'B1', 'B9', 'B1', 'uuid-1'])).toEqual(['uuid-2', 'uuid-1']);
    expect(a.toReal('B1')).toEqual([]);
  });
  test('aliasBeliefs swaps ids only', () => {
    const { aliased, toReal } = aliasBeliefs([{ id: 'x-long', quote: 'q' }]);
    expect(aliased).toEqual([{ id: 'B1', quote: 'q' }]);
    expect(toReal(['B1'])).toEqual(['x-long']);
  });
});
