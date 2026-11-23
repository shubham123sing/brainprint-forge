// Accuracy, baseline and cross-validation folds. No Forge imports.
import { STANCES } from './beliefs.js';

export const MIN_CHECKS = 5;

/** Majority stance among labels; ties broken in the order agree > neutral > disagree. */
export function majorityStance(labels) {
  const counts = { agree: 0, neutral: 0, disagree: 0 };
  for (const l of labels) if (l in counts) counts[l]++;
  let best = 'agree';
  for (const s of STANCES) if (counts[s] > counts[best]) best = s;
  return best;
}

/**
 * Stats over resolved checks [{predicted_stance, actual_stance}].
 * baseline = accuracy of always predicting the brain's majority actual stance.
 */
export function accuracyStats(checks) {
  const resolved = checks.filter((c) => c && c.actual_stance && c.predicted_stance);
  const n = resolved.length;
  if (!n) return { checks: 0, accuracy: null, baseline: null, majority: null, weak: true, reason: 'no checks yet' };
  const correct = resolved.filter((c) => c.predicted_stance === c.actual_stance).length;
  const majority = majorityStance(resolved.map((c) => c.actual_stance));
  const baseCorrect = resolved.filter((c) => c.actual_stance === majority).length;
  const accuracy = correct / n;
  const baseline = baseCorrect / n;
  let reason = null;
  if (n < MIN_CHECKS) reason = `only ${n} check${n === 1 ? '' : 's'}`;
  else if (accuracy <= baseline) reason = 'not better than baseline';
  return { checks: n, correct, accuracy, baseline, majority, weak: reason !== null, reason };
}

export function pct(x) {
  return x == null ? '–' : `${Math.round(x * 100)}%`;
}

/** One-line summary used in UI, comments and Rovo. */
export function accuracyLine(stats) {
  if (!stats || !stats.checks) return 'unproven (no checks yet)';
  const base = `${pct(stats.accuracy)} vs ${pct(stats.baseline)} baseline over ${stats.checks} checks`;
  return stats.weak ? `${base} — weak/unproven (${stats.reason})` : base;
}

/** Deterministic round-robin folds: item i goes to fold i % k. */
export function makeFolds(items, k = 4) {
  const folds = Array.from({ length: k }, () => []);
  items.forEach((it, i) => folds[i % k].push(it));
  return folds.filter((f) => f.length);
}

/**
 * k-fold cross-validation over answered probes.
 * answers: [{probe_id, statement, actual_stance, belief_id}]
 * predictFold(heldOut, excludeBeliefIds) -> Promise<[{probe_id, stance, used_belief_ids}]>
 * Baseline per fold = majority stance of the TRAINING answers.
 */
export async function crossValidate(answers, predictFold, k = 4) {
  const folds = makeFolds(answers, Math.min(k, answers.length));
  const results = [];
  let baseCorrect = 0;
  for (let i = 0; i < folds.length; i++) {
    const heldOut = folds[i];
    const training = folds.filter((_, j) => j !== i).flat();
    const trainMajority = majorityStance(training.map((a) => a.actual_stance));
    const exclude = new Set(heldOut.map((a) => a.belief_id).filter(Boolean));
    const preds = await predictFold(heldOut, exclude);
    const byProbe = new Map((preds ?? []).map((p) => [p.probe_id, p]));
    for (const a of heldOut) {
      const p = byProbe.get(a.probe_id);
      const predicted = p && STANCES.includes(p.stance) ? p.stance : trainMajority;
      results.push({
        probe_id: a.probe_id,
        predicted_stance: predicted,
        actual_stance: a.actual_stance,
        correct: predicted === a.actual_stance,
        used_belief_ids: p?.used_belief_ids ?? [],
        fold: i,
      });
      if (a.actual_stance === trainMajority) baseCorrect++;
    }
  }
  const n = results.length;
  return {
    results,
    folds: folds.length,
    n,
    accuracy: n ? results.filter((r) => r.correct).length / n : null,
    baseline: n ? baseCorrect / n : null,
  };
}
