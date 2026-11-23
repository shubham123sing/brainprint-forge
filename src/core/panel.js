// Panel answer + synthesis prompts and validation. No Forge imports.
import { formatEvidence } from './evidence.js';
import { filterIds } from './predict.js';
import { truncate } from './text.js';

export const REACTIONS = ['enthusiastic', 'positive', 'neutral', 'skeptical', 'opposed'];
export const MAX_BRAINS = 5;
export const EXCERPT_CHARS = 12000;

export function buildPanelMessages(brain, question, contextTitle, excerpt, evidence, mode = 'page') {
  const style = brain.style || {};
  const framing =
    mode === 'epic'
      ? 'This is a PRE-MORTEM: imagine this epic has failed six months from now. From your point of view, why did it fail?'
      : 'React to the document as this stakeholder would in a review.';
  const system = [
    `You are role-playing the stakeholder "${brain.name}"${brain.description ? ` (${brain.description})` : ''} in a rehearsal.`,
    `Speak in first person in this voice: tone ${style.tone || 'plain'}; vocabulary ${style.vocabulary || 'everyday'};` +
      ` sentence length ${style.sentence_length || 'medium'}.` +
      (style.signature_phrases?.length ? ` You sometimes say things like: ${style.signature_phrases.join(' / ')}.` : ''),
    framing,
    'Ground EVERYTHING in the beliefs listed below. For topics without a belief, say "I don\'t have a view on this".',
    'Never invent facts about the document; only refer to what the document excerpt says.',
    'Return JSON only:',
    '{"reaction":"enthusiastic"|"positive"|"neutral"|"skeptical"|"opposed","says":string (2-4 sentences in your voice),' +
      '"concerns":[string] (0-4 short items),"would_do":string (one sentence: what you would ask for or do),' +
      '"cited_belief_ids":[string] (ids of the beliefs you relied on)}',
  ].join('\n');
  const user = [
    `Question: ${question}`,
    '',
    `Document: ${contextTitle || '(untitled)'}`,
    '"""',
    truncate(excerpt, EXCERPT_CHARS),
    '"""',
    '',
    `Your beliefs (cite by bracketed id):`,
    formatEvidence(evidence),
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/** Validate a panel answer; citations are filtered to the ids the server supplied. */
export function validatePanelAnswer(raw, suppliedIds) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Panel answer is not an object');
  const reaction = String(raw.reaction ?? '').toLowerCase();
  const says = String(raw.says ?? '').trim();
  if (!says) throw new Error('Panel answer has no "says"');
  return {
    reaction: REACTIONS.includes(reaction) ? reaction : 'neutral',
    says: truncate(says, 1500),
    concerns: (Array.isArray(raw.concerns) ? raw.concerns : [])
      .map((c) => truncate(String(c).trim(), 300))
      .filter(Boolean)
      .slice(0, 4),
    would_do: truncate(String(raw.would_do ?? '').trim(), 400),
    cited_belief_ids: filterIds(raw.cited_belief_ids, new Set(suppliedIds)),
  };
}

/**
 * responses: [{brain_name, reaction, says, concerns, would_do, citations:[{id, quote}]}]
 */
export function buildSynthesisMessages(question, contextTitle, responses, mode = 'page') {
  const system = [
    'You synthesise a rehearsal panel of stakeholder role-brains. Use ONLY what the panel said.',
    mode === 'epic'
      ? 'This is a pre-mortem of a Jira epic: "Imagine this epic failed. Why?". Turn the failure reasons into concrete risks.'
      : 'Find agreement, conflict, and a joint solution that would satisfy the most important concerns.',
    'Return JSON only:',
    '{"agreements":[string],"conflicts":[{"between":[brain names],"about":string,"positions":string}],' +
      '"joint_solution":string,"questions_for_real_stakeholders":[string] (2-4),' +
      '"risks":[{"title":string (<= 80 chars),"why":string,"brains":[brain names],"cited_belief_ids":[string]}] (0-5)}',
    'Only use brain names and belief ids that appear in the panel input.',
  ].join('\n');
  const user = [
    `Question: ${question}`,
    `About: ${contextTitle || '(untitled)'}`,
    '',
    ...responses.map((r) =>
      [
        `## ${r.brain_name} — ${r.reaction}`,
        `Says: ${r.says}`,
        r.concerns?.length ? `Concerns: ${r.concerns.join('; ')}` : '',
        r.would_do ? `Would do: ${r.would_do}` : '',
        r.citations?.length ? `Cited: ${r.citations.map((c) => `[${c.id}] "${c.quote}"`).join(' ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    ),
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function validateSynthesis(raw, brainNames, suppliedIds) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Synthesis is not an object');
  const names = new Set(brainNames);
  const ids = new Set(suppliedIds);
  const strList = (v, n, max = 400) =>
    (Array.isArray(v) ? v : [])
      .map((s) => truncate(String(s).trim(), max))
      .filter(Boolean)
      .slice(0, n);
  return {
    agreements: strList(raw.agreements, 6),
    conflicts: (Array.isArray(raw.conflicts) ? raw.conflicts : [])
      .map((c) => ({
        between: strList(c?.between, 5, 60).filter((n) => names.has(n)),
        about: truncate(String(c?.about ?? '').trim(), 200),
        positions: truncate(String(c?.positions ?? '').trim(), 600),
      }))
      .filter((c) => c.about)
      .slice(0, 5),
    joint_solution: truncate(String(raw.joint_solution ?? '').trim(), 1500),
    questions_for_real_stakeholders: strList(raw.questions_for_real_stakeholders, 4, 300),
    risks: (Array.isArray(raw.risks) ? raw.risks : [])
      .map((r) => ({
        title: truncate(String(r?.title ?? '').trim(), 80),
        why: truncate(String(r?.why ?? '').trim(), 800),
        brains: strList(r?.brains, 5, 60).filter((n) => names.has(n)),
        cited_belief_ids: filterIds(r?.cited_belief_ids, ids),
      }))
      .filter((r) => r.title)
      .slice(0, 5),
  };
}
