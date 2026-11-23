// Stance prediction prompts + validation. No Forge imports.
import { STANCES } from './beliefs.js';
import { formatEvidence } from './evidence.js';

function styleLine(style) {
  if (!style) return '';
  return `Style: tone ${style.tone || '?'}; vocabulary ${style.vocabulary || '?'}.`;
}

/**
 * Predict stances for several statements at once (1 LLM call).
 * items: [{probe_id, statement}]; evidence: beliefs the model may use.
 */
export function buildPredictMessages(brain, items, evidence) {
  const system = [
    `You predict how the stakeholder "${brain.name}" would respond to statements.`,
    'Use ONLY the beliefs listed below. Do not use general knowledge about such roles.',
    'If the beliefs give no signal for a statement, answer "neutral".',
    'Return JSON only: {"predictions":[{"probe_id":string,"stance":"agree"|"neutral"|"disagree","used_belief_ids":[string]}]}',
    'used_belief_ids must be ids from the list (the bracketed ids).',
  ].join('\n');
  const user = [
    `Brain: ${brain.name}${brain.description ? ` — ${brain.description}` : ''}`,
    styleLine(brain.style),
    'Beliefs:',
    formatEvidence(evidence),
    '',
    'Statements:',
    ...items.map((it) => `- probe_id ${it.probe_id}: ${it.statement}`),
  ]
    .filter((l) => l !== '')
    .join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/** Keep only known probe ids, valid stances and supplied belief ids. */
export function validatePredictions(raw, items, suppliedIds) {
  const allowed = new Set(suppliedIds);
  const wanted = new Set(items.map((i) => i.probe_id));
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.predictions) ? raw.predictions : [];
  const out = [];
  const seen = new Set();
  for (const p of list) {
    const id = String(p?.probe_id ?? '');
    if (!wanted.has(id) || seen.has(id)) continue;
    const stance = String(p.stance ?? '').toLowerCase();
    if (!STANCES.includes(stance)) continue;
    seen.add(id);
    out.push({ probe_id: id, stance, used_belief_ids: filterIds(p.used_belief_ids, allowed) });
  }
  if (!out.length && items.length) throw new Error('No valid predictions');
  return out;
}

export function filterIds(ids, allowed) {
  if (!Array.isArray(ids)) return [];
  const out = [];
  for (const id of ids) {
    const s = String(id);
    if (allowed.has(s) && !out.includes(s)) out.push(s);
  }
  return out;
}
