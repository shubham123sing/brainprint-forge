// Business logic shared by UI resolvers, Rovo actions and the queue consumer.
import { kvs } from '@forge/kvs';
import { Queue } from '@forge/events';
import * as db from './db/repo.js';
import { DEFAULT_SETTINGS, ALLOWED_MODELS, MAX_BRAINS_PER_PANEL, QUEUE_KEY, REVIEW_DAYS, SCHEMA_VERSION, EVIDENCE_K } from './config.js';
import { makeCompleter } from './llm.js';
import { callJson } from './core/json.js';
import { buildExtractMessages, validateExtraction, quizAnswerMessage, STANCES, MAX_MESSAGE_CHARS } from './core/beliefs.js';
import { selectEvidence, pickLeastKnownProbe, aliasBeliefs } from './core/evidence.js';
import { accuracyStats, crossValidate } from './core/accuracy.js';
import finance from '../data/examples/finance-approver.json';
import security from '../data/examples/security-reviewer.json';
import support from '../data/examples/support-lead.json';
import customer from '../data/examples/enterprise-customer.json';
import { buildPredictMessages, validatePredictions } from './core/predict.js';
import { MAX_BRAINS } from './core/panel.js';
import { truncate, REHEARSAL_LABEL, quoteAppearsIn } from './core/text.js';

export class UserError extends Error {}

const queue = new Queue({ key: QUEUE_KEY });

// ---------------- setup / settings ----------------
export async function isReady() {
  return (await kvs.get('schema:version')) === SCHEMA_VERSION;
}

/** Ensure the schema exists; enqueues a MIGRATE job at most once a minute. */
export async function ensureReady() {
  if (await isReady()) return true;
  const last = (await kvs.get('schema:enqueuedAt')) ?? 0;
  if (Date.now() - last > 60_000) {
    await kvs.set('schema:enqueuedAt', Date.now());
    await queue.push({ body: { type: 'MIGRATE' } });
  }
  return false;
}

export async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...((await kvs.get('settings')) ?? {}) };
}

export async function saveSettings(input) {
  const s = await getSettings();
  if (ALLOWED_MODELS.includes(input.brainModel)) s.brainModel = input.brainModel;
  if (ALLOWED_MODELS.includes(input.synthesisModel)) s.synthesisModel = input.synthesisModel;
  if (input.maxBrains != null) s.maxBrains = Math.max(2, Math.min(MAX_BRAINS_PER_PANEL, Number(input.maxBrains) || MAX_BRAINS_PER_PANEL));
  if (input.allowSelf != null) s.allowSelf = !!input.allowSelf;
  await kvs.set('settings', s);
  return s;
}

export async function enqueue(body) {
  await queue.push({ body });
}

export async function setJob(key, value) {
  await kvs.set(`job:${key}`, { ...value, at: Date.now() });
}
export async function getJob(key) {
  return (await kvs.get(`job:${key}`)) ?? null;
}

// ---------------- permissions ----------------
export const canView = (brain, accountId) => !!brain && (brain.kind !== 'SELF' || brain.owner_account_id === accountId || brain.shared);
export const canEdit = (brain, accountId) => !!brain && (brain.kind !== 'SELF' || brain.owner_account_id === accountId);

async function loadBrain(brainId, accountId, { edit = false } = {}) {
  const brain = await db.getBrain(brainId);
  if (!brain || !canView(brain, accountId)) throw new UserError('Brain not found.');
  if (edit && !canEdit(brain, accountId)) throw new UserError('Only the owner can change a self brain.');
  return brain;
}

// ---------------- brains ----------------
function reviewStatus(reviewBy) {
  if (!reviewBy) return 'none';
  const days = (new Date(reviewBy).getTime() - Date.now()) / 86_400_000;
  if (days < 0) return 'lapsed';
  if (days <= 14) return 'due soon';
  return 'ok';
}

function addDays(days) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export async function brainSummaries(accountId) {
  const brains = (await db.listBrains()).filter((b) => canView(b, accountId));
  const ids = brains.map((b) => b.id);
  const [counts, checks] = await Promise.all([db.countBeliefsByBrain(ids), db.listResolvedChecksForBrains(ids)]);
  return brains.map((b) => {
    const stats = accuracyStats(checks.filter((c) => c.brain_id === b.id));
    return {
      id: b.id,
      name: b.name,
      description: b.description,
      kind: b.kind,
      owner: b.owner_account_id,
      mine: b.owner_account_id === accountId,
      shared: b.shared,
      editable: canEdit(b, accountId),
      version: b.version,
      reviewBy: b.review_by ? String(b.review_by).slice(0, 10) : null,
      review: reviewStatus(b.review_by),
      beliefs: counts[b.id] ?? 0,
      stats,
    };
  });
}

export async function createBrain({ name, description, kind }, accountId) {
  const n = String(name ?? '').trim();
  if (!n || n.length > 40) throw new UserError('Name must be 1–40 characters.');
  const k = kind === 'SELF' ? 'SELF' : 'ROLE';
  if (k === 'SELF' && !(await getSettings()).allowSelf) throw new UserError('Self brains are turned off by an admin.');
  if ((await db.findBrainsByName(n)).length) throw new UserError('A brain with this name already exists.');
  return db.insertBrain({
    name: n,
    description: truncate(String(description ?? '').trim(), 300),
    kind: k,
    owner_account_id: k === 'SELF' ? accountId : null,
    shared: k !== 'SELF',
    review_by: addDays(REVIEW_DAYS),
    created_by: accountId,
  });
}

export async function updateBrain(brainId, input, accountId) {
  await loadBrain(brainId, accountId, { edit: true });
  const fields = {};
  if (input.description != null) fields.description = truncate(String(input.description), 300);
  if (input.shared != null) fields.shared = !!input.shared;
  if (input.markReviewed) fields.review_by = addDays(REVIEW_DAYS);
  await db.updateBrain(brainId, fields);
}

export async function deleteBrain(brainId, accountId) {
  await loadBrain(brainId, accountId, { edit: true });
  await db.deleteBrainCascade(brainId);
}

export async function brainDetail(brainId, accountId) {
  const brain = await loadBrain(brainId, accountId);
  const [beliefs, checks] = await Promise.all([db.listBeliefs(brainId, 200), db.listChecks(brainId)]);
  const resolved = checks.filter((c) => c.status === 'resolved');
  return {
    brain: { ...brain, editable: canEdit(brain, accountId), mine: brain.owner_account_id === accountId, review: reviewStatus(brain.review_by) },
    beliefs,
    stats: accuracyStats(resolved),
    quizStats: accuracyStats(resolved.filter((c) => c.mode === 'quiz')),
    cvStats: accuracyStats(resolved.filter((c) => c.mode === 'cv')),
    recentChecks: resolved.slice(0, 15),
    cvJob: await getJob(`cv:${brainId}`),
  };
}

// ---------------- talk ----------------
export async function talk(brainId, text, accountId) {
  const brain = await loadBrain(brainId, accountId, { edit: true });
  const message = String(text ?? '').trim();
  if (!message) throw new UserError('Type something first.');
  if (message.length > MAX_MESSAGE_CHARS) throw new UserError(`Keep it under ${MAX_MESSAGE_CHARS} characters.`);
  const settings = await getSettings();
  const complete = makeCompleter({ model: settings.brainModel, maxTokens: 1500 });
  const { value } = await callJson(complete, buildExtractMessages(message, brain));
  const { kept, dropped, style } = validateExtraction(value, message);
  const messageId = await db.insertMessage({ brain_id: brainId, text: message, source: 'talk', author_account_id: accountId });
  const saved = kept.length ? await db.insertBeliefs(kept.map((b) => ({ ...b, brain_id: brainId, message_id: messageId }))) : [];
  await db.updateBrain(brainId, style ? { style } : {});
  return { messageId, message, beliefs: saved, dropped };
}

export async function editBelief(beliefId, stance, accountId) {
  const b = await db.getBelief(beliefId);
  if (!b) throw new UserError('Belief not found.');
  await loadBrain(b.brain_id, accountId, { edit: true });
  if (!STANCES.includes(stance)) throw new UserError('Bad stance.');
  await db.updateBeliefStance(beliefId, stance);
  await db.updateBrain(b.brain_id, {});
}

export async function removeBelief(beliefId, accountId) {
  const b = await db.getBelief(beliefId);
  if (!b) throw new UserError('Belief not found.');
  await loadBrain(b.brain_id, accountId, { edit: true });
  await db.deleteBelief(beliefId);
  await db.updateBrain(b.brain_id, {});
}

// ---------------- prediction ----------------
/** items: [{probe_id, statement}]. Returns validated predictions + the evidence used. */
export async function predictMany(brain, items, beliefs, { exclude = new Set(), model } = {}) {
  const evidenceMap = new Map();
  for (const it of items) for (const b of selectEvidence(beliefs, it.statement, 8, exclude)) evidenceMap.set(b.id, b);
  const evidence = [...evidenceMap.values()].slice(0, 40);
  const complete = makeCompleter({ model: model ?? (await getSettings()).brainModel, maxTokens: 600 + items.length * 120 });
  const { aliased, aliases, toReal } = aliasBeliefs(evidence);
  const { value } = await callJson(complete, buildPredictMessages(brain, items, aliased), (raw) => validatePredictions(raw, items, aliases));
  return { predictions: value.map((p) => ({ ...p, used_belief_ids: toReal(p.used_belief_ids) })), evidence };
}

export async function predictOne(brainId, statement, accountId) {
  const brain = await loadBrain(brainId, accountId);
  const beliefs = await db.listBeliefs(brainId);
  const { predictions, evidence } = await predictMany(brain, [{ probe_id: 'q', statement }], beliefs);
  const p = predictions[0];
  const byId = new Map(evidence.map((b) => [b.id, b]));
  return { brain, stance: p.stance, used: p.used_belief_ids.map((id) => byId.get(id)).filter(Boolean) };
}

// ---------------- quiz ----------------
export async function quizNext(brainId, accountId) {
  const brain = await loadBrain(brainId, accountId, { edit: true });
  const checks = await db.listChecks(brainId);
  const pending = checks.find((c) => c.status === 'pending' && c.mode === 'quiz');
  if (pending) {
    const probe = await db.getProbe(pending.probe_id);
    return { checkId: pending.id, probe, resumed: true };
  }
  const [probes, beliefs] = await Promise.all([db.listProbes(), db.listBeliefs(brainId)]);
  const asked = new Set([...checks.map((c) => c.probe_id), ...beliefs.filter((b) => b.probe_id).map((b) => b.probe_id)]);
  const probe = pickLeastKnownProbe(probes, beliefs, asked);
  if (!probe) return { done: true };
  // The brain commits its prediction BEFORE the user answers; it is stored and hidden until reveal.
  const { predictions } = await predictMany(brain, [{ probe_id: probe.id, statement: probe.statement }], beliefs);
  const [check] = await db.insertChecks([
    { brain_id: brainId, probe_id: probe.id, predicted_stance: predictions[0].stance, used_belief_ids: predictions[0].used_belief_ids, mode: 'quiz' },
  ]);
  return { checkId: check.id, probe };
}

export async function quizAnswer(checkId, stance, reason, accountId) {
  if (!STANCES.includes(stance)) throw new UserError('Pick agree, neutral or disagree.');
  const check = await db.getCheck(checkId);
  if (!check || check.status !== 'pending') throw new UserError('This question was already answered.');
  await loadBrain(check.brain_id, accountId, { edit: true });
  const resolved = await db.resolveCheck(checkId, stance);
  const probe = await db.getProbe(check.probe_id);
  const text = quizAnswerMessage(probe.statement, stance, reason);
  const messageId = await db.insertMessage({ brain_id: check.brain_id, text, source: 'quiz', author_account_id: accountId });
  const [belief] = await db.insertBeliefs([
    { brain_id: check.brain_id, statement: probe.statement, topic: probe.topic, stance, strength: 2, quote: text, message_id: messageId, probe_id: probe.id },
  ]);
  const used = await db.getBeliefsByIds(check.used_belief_ids);
  const all = (await db.listChecks(check.brain_id)).filter((c) => c.status === 'resolved');
  await db.updateBrain(check.brain_id, {});
  return { probe, predicted: check.predicted_stance, actual: stance, correct: resolved.correct, used, newBelief: belief, stats: accuracyStats(all) };
}

// ---------------- cross-validation (runs in consumer) ----------------
export async function runCrossValidation(brainId) {
  const brain = await db.getBrain(brainId);
  if (!brain) return;
  const answers = await db.listAnsweredProbes(brainId);
  if (answers.length < 4) {
    await setJob(`cv:${brainId}`, { status: 'error', message: 'Need at least 4 answered quiz questions for 4-fold cross-validation.' });
    return;
  }
  await setJob(`cv:${brainId}`, { status: 'running', done: 0, total: 4 });
  const beliefs = await db.listBeliefs(brainId);
  let done = 0;
  const report = await crossValidate(answers.slice(0, 40), async (heldOut, exclude) => {
    const { predictions } = await predictMany(
      brain,
      heldOut.map((a) => ({ probe_id: a.probe_id, statement: a.statement })),
      beliefs,
      { exclude }
    );
    await setJob(`cv:${brainId}`, { status: 'running', done: ++done, total: 4 });
    return predictions;
  });
  await db.deleteChecks(brainId, 'cv');
  await db.insertChecks(
    report.results.map((r) => ({
      brain_id: brainId,
      probe_id: r.probe_id,
      predicted_stance: r.predicted_stance,
      actual_stance: r.actual_stance,
      correct: r.correct,
      used_belief_ids: r.used_belief_ids,
      mode: 'cv',
    }))
  );
  await setJob(`cv:${brainId}`, {
    status: 'done',
    n: report.n,
    folds: report.folds,
    accuracy: report.accuracy,
    baseline: report.baseline,
  });
}

// ---------------- example brains (runs in consumer) ----------------
export async function seedExamples(accountId) {
  const examples = [finance, security, support, customer];
  const probes = new Map((await db.listProbes()).map((p) => [p.id, p]));
  const created = [];
  for (const ex of examples) {
    if ((await db.findBrainsByName(ex.name)).length) continue;
    const brainId = await db.insertBrain({
      name: ex.name,
      description: `${ex.description} Example – built from scripted answers.`,
      kind: 'EXAMPLE',
      shared: true,
      review_by: addDays(REVIEW_DAYS),
      style: ex.style,
      created_by: accountId,
    });
    const msgIds = [];
    for (const text of ex.messages) msgIds.push(await db.insertMessage({ brain_id: brainId, text, source: 'example', author_account_id: accountId }));
    // Same verbatim check as live extraction.
    const beliefs = ex.beliefs
      .filter((b) => quoteAppearsIn(b.quote, ex.messages[b.message]))
      .map((b) => ({ brain_id: brainId, statement: b.statement, topic: b.topic, stance: b.stance, strength: b.strength, quote: b.quote, message_id: msgIds[b.message] }));
    for (const a of ex.answers) {
      const p = probes.get(a.probe);
      if (!p) continue;
      const mid = await db.insertMessage({ brain_id: brainId, text: a.reason, source: 'example', author_account_id: accountId });
      beliefs.push({ brain_id: brainId, statement: p.statement, topic: p.topic, stance: a.stance, strength: 2, quote: a.reason, message_id: mid, probe_id: p.id });
    }
    await db.insertBeliefs(beliefs);
    created.push(brainId);
  }
  return created;
}

// ---------------- panels ----------------
export async function pickPanelBrains(brainIds, accountId) {
  const settings = await getSettings();
  const max = Math.min(settings.maxBrains, MAX_BRAINS);
  const summaries = await brainSummaries(accountId);
  let chosen;
  if (brainIds?.length) {
    const want = new Set(brainIds);
    chosen = summaries.filter((s) => want.has(s.id));
  } else {
    chosen = [...summaries]
      .filter((s) => s.beliefs > 0)
      .sort((a, b) => Number(a.stats.weak) - Number(b.stats.weak) || (b.stats.accuracy ?? 0) - (a.stats.accuracy ?? 0) || b.beliefs - a.beliefs)
      .slice(0, 4);
  }
  if (chosen.length < 1) throw new UserError('Pick at least one brain (or load the example brains first).');
  if (chosen.length > max) throw new UserError(`Pick at most ${max} brains.`);
  return chosen;
}

export async function startPanel({ contextType, contextId, contextTitle, excerpt, question, brainIds }, accountId) {
  const q = truncate(String(question ?? '').trim() || 'How will these stakeholders react to this proposal?', 500);
  const brains = await pickPanelBrains(brainIds, accountId);
  const panelId = await db.insertPanel({
    context_type: contextType,
    context_id: String(contextId),
    context_title: truncate(contextTitle ?? '', 390),
    question: q,
    context_excerpt: excerpt ?? '',
    brain_ids: brains.map((b) => b.id),
    requested_by: accountId,
  });
  await db.addEdges([
    {
      from_type: 'PANEL',
      from_id: panelId,
      rel: 'ABOUT',
      to_type: contextType === 'jira_epic' ? 'ISSUE' : 'PAGE',
      to_id: String(contextId),
    },
  ]);
  await setJob(`panel:${panelId}`, { status: 'queued', done: 0, total: brains.length + 1, step: 'Queued' });
  await enqueue({ type: 'PANEL', panelId });
  return { panelId, brains: brains.map((b) => b.name) };
}

/** Full panel result for the requester. Citations are resolved to stored quotes. */
export async function panelResult(panelId, accountId) {
  const panel = await db.getPanel(panelId);
  if (!panel || panel.requested_by !== accountId) throw new UserError('Panel not found.');
  const [responses, brains, job] = await Promise.all([db.listResponses(panelId), db.getBrainsByIds(panel.brain_ids), getJob(`panel:${panelId}`)]);
  const names = new Map(brains.map((b) => [b.id, b]));
  const citedIds = [...new Set(responses.flatMap((r) => r.cited_belief_ids))];
  const cited = new Map((await db.getBeliefsByIds(citedIds)).map((b) => [b.id, b]));
  const { context_excerpt, ...panelLite } = panel;
  return {
    panel: panelLite,
    progress: job,
    label: REHEARSAL_LABEL,
    responses: responses.map((r) => ({
      id: r.id,
      brain_id: r.brain_id,
      brain_name: names.get(r.brain_id)?.name ?? '(deleted brain)',
      brain_kind: names.get(r.brain_id)?.kind,
      reaction: r.reaction,
      says: r.says,
      concerns: r.concerns,
      would_do: r.would_do,
      error: r.error,
      accuracy: r.accuracy_snapshot,
      citations: r.cited_belief_ids
        .map((id) => cited.get(id))
        .filter(Boolean)
        .map((b) => ({ id: b.id, quote: b.quote, statement: b.statement, stance: b.stance, topic: b.topic })),
    })),
  };
}
