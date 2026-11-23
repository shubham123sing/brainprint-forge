// Deterministic evidence selection (no embeddings). No Forge imports.
import { keywords } from './text.js';

/** Score = (keyword overlap with statement/topic/quote) * strength. Topic hits count double. */
export function scoreBelief(belief, qWords) {
  if (!qWords.length) return 0;
  const words = new Set(keywords(`${belief.statement} ${belief.quote}`, 80));
  const topicWords = new Set(keywords(belief.topic ?? '', 5));
  let hits = 0;
  for (const w of qWords) {
    if (topicWords.has(w)) hits += 2;
    else if (words.has(w)) hits += 1;
  }
  return hits * (Number(belief.strength) || 1);
}

/**
 * Pick up to k beliefs for a question: best keyword matches first, then fill with the
 * strongest remaining beliefs so every brain has something to stand on.
 * `exclude` is a Set of belief ids that must not be used (e.g. held-out CV answers).
 */
export function selectEvidence(beliefs, question, k = 12, exclude = new Set()) {
  const qWords = keywords(question, 60);
  const pool = beliefs.filter((b) => b.status !== 'retired' && !exclude.has(b.id));
  const scored = pool.map((b) => ({ b, s: scoreBelief(b, qWords) }));
  scored.sort((x, y) => y.s - x.s || (Number(y.b.strength) || 0) - (Number(x.b.strength) || 0));
  const matched = scored.filter((x) => x.s > 0).slice(0, k).map((x) => x.b);
  if (matched.length >= k) return matched;
  const used = new Set(matched.map((b) => b.id));
  const fill = scored
    .filter((x) => !used.has(x.b.id))
    .slice(0, k - matched.length)
    .map((x) => x.b);
  return [...matched, ...fill];
}

/** How much evidence a brain has on a statement (used to pick the least-known quiz probe). */
export function evidenceStrength(beliefs, statement) {
  const qWords = keywords(statement, 30);
  return beliefs.reduce((acc, b) => acc + scoreBelief(b, qWords), 0);
}

/** Choose the probe with least evidence among probes not yet asked; ties broken by bank order. */
export function pickLeastKnownProbe(probes, beliefs, askedProbeIds) {
  const asked = new Set(askedProbeIds);
  let best;
  let bestScore = Infinity;
  for (const p of probes) {
    if (asked.has(p.id)) continue;
    const s = evidenceStrength(beliefs, `${p.topic} ${p.statement}`);
    if (s < bestScore) {
      best = p;
      bestScore = s;
    }
  }
  return best;
}

/** Compact evidence block for prompts. Each line carries the id the model must cite. */
export function formatEvidence(beliefs) {
  if (!beliefs.length) return '(no stored beliefs)';
  return beliefs
    .map((b) => `[${b.id}] (${b.topic}; ${b.stance}; strength ${b.strength}) ${b.statement} — quote: "${b.quote}"`)
    .join('\n');
}

/**
 * Short aliases (B1, B2, …) for ids shown to the LLM. Long UUIDs waste output tokens and get
 * truncated or mistyped; the model cites aliases and code maps them back to real ids.
 * Unknown aliases are dropped, so citations still can only point at supplied beliefs.
 */
export function makeAliases(ids, prefix = 'B') {
  const toAlias = new Map();
  const toRealMap = new Map();
  ids.forEach((id, i) => {
    if (toAlias.has(id)) return;
    const a = `${prefix}${toAlias.size + 1}`;
    toAlias.set(id, a);
    toRealMap.set(a, id);
  });
  return {
    alias: (id) => toAlias.get(id) ?? id,
    aliases: [...toRealMap.keys()],
    toReal: (aliasIds) =>
      (Array.isArray(aliasIds) ? aliasIds : [])
        .map((a) => toRealMap.get(String(a).trim().toUpperCase()))
        .filter((x, i, all) => x && all.indexOf(x) === i),
  };
}

/** Beliefs with their ids replaced by aliases, plus the alias helper. */
export function aliasBeliefs(beliefs, prefix = 'B') {
  const a = makeAliases(beliefs.map((b) => b.id), prefix);
  return { ...a, aliased: beliefs.map((b) => ({ ...b, id: a.alias(b.id) })) };
}
