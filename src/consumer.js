// Async queue consumer: all slow work (migrations, seeding, cross-validation, panel runs).
import { kvs } from '@forge/kvs';
import * as db from './db/repo.js';
import { runMigrations } from './db/schema.js';
import { SCHEMA_VERSION, EVIDENCE_K, MAX_BELIEFS_LOADED } from './config.js';
import { getSettings, setJob, seedExamples, runCrossValidation, enqueue } from './service.js';
import { makeCompleter, LlmUnavailableError } from './llm.js';
import { callJson } from './core/json.js';
import { selectEvidence, aliasBeliefs, makeAliases } from './core/evidence.js';
import { accuracyStats } from './core/accuracy.js';
import { buildPanelMessages, validatePanelAnswer, buildSynthesisMessages, validateSynthesis, MAX_BRAINS } from './core/panel.js';
import { truncate } from './core/text.js';

export async function handler(event) {
  const body = event?.body ?? {};
  try {
    switch (body.type) {
      case 'MIGRATE':
        await runMigrations();
        await kvs.set('schema:version', SCHEMA_VERSION);
        // First install: load the 4 labelled example brains so a fresh site (e.g. a judge's)
        // never opens to an empty app. Runs once per installation.
        if (!(await kvs.get('seed:auto')) && (await db.listBrains()).length === 0) {
          await kvs.set('seed:auto', Date.now());
          await setJob('seed', { status: 'running' });
          const created = await seedExamples('app');
          for (const id of created) await enqueue({ type: 'CROSS_VALIDATE', brainId: id });
          await setJob('seed', { status: 'done', created: created.length });
        }
        return;
      case 'SEED_EXAMPLES': {
        await setJob('seed', { status: 'running' });
        const created = await seedExamples(body.accountId);
        // Measure each example brain honestly: 4-fold CV over its scripted answers (4 LLM calls each).
        for (const id of created) await enqueue({ type: 'CROSS_VALIDATE', brainId: id });
        await setJob('seed', { status: 'done', created: created.length });
        return;
      }
      case 'CROSS_VALIDATE':
        await runCrossValidation(body.brainId);
        return;
      case 'PANEL':
        await runPanel(body.panelId);
        return;
      default:
        console.warn('Unknown job', body.type);
    }
  } catch (e) {
    console.error(`Job ${body.type} failed`, e);
    if (body.type === 'PANEL') {
      await db.updatePanel(body.panelId, { status: 'error', error: truncate(e.message, 500) });
      await setJob(`panel:${body.panelId}`, { status: 'error', step: e.message });
    } else if (body.type === 'CROSS_VALIDATE') {
      await setJob(`cv:${body.brainId}`, { status: 'error', message: e.message });
    } else if (body.type === 'SEED_EXAMPLES') {
      await setJob('seed', { status: 'error', message: e.message });
    }
  }
}

/** At most MAX_BRAINS per-brain calls + 1 synthesis call. Brains run sequentially to respect rate limits. */
export async function runPanel(panelId) {
  const panel = await db.getPanel(panelId);
  if (!panel || panel.status === 'done') return;
  const settings = await getSettings();
  const usage = { brain: {}, synthesis: {} };
  const mode = panel.context_type === 'jira_epic' ? 'epic' : 'page';
  const brains = (await db.getBrainsByIds(panel.brain_ids.slice(0, MAX_BRAINS))).sort(
    (a, b) => panel.brain_ids.indexOf(a.id) - panel.brain_ids.indexOf(b.id)
  );
  const total = brains.length + 1;
  await db.updatePanel(panelId, { status: 'running' });

  const done = [];
  const allChecks = await db.listResolvedChecksForBrains(brains.map((b) => b.id));
  const brainComplete = makeCompleter({ model: settings.brainModel, maxTokens: 1500, usage: usage.brain });
  const evidenceQuery = `${panel.question} ${panel.context_title} ${String(panel.context_excerpt ?? '').slice(0, 4000)}`;

  for (let i = 0; i < brains.length; i++) {
    const brain = brains[i];
    await setJob(`panel:${panelId}`, { status: 'running', done: i, total, step: `${brain.name} is reading…` });
    const stats = accuracyStats(allChecks.filter((c) => c.brain_id === brain.id));
    const beliefs = await db.listBeliefs(brain.id, MAX_BELIEFS_LOADED);
    const evidence = selectEvidence(beliefs, evidenceQuery, EVIDENCE_K);
    const { aliased, aliases, toReal } = aliasBeliefs(evidence);
    try {
      const { value: answer } = await callJson(
        brainComplete,
        buildPanelMessages(brain, panel.question, panel.context_title, panel.context_excerpt, aliased, mode),
        (raw) => validatePanelAnswer(raw, aliases)
      );
      const value = { ...answer, cited_belief_ids: toReal(answer.cited_belief_ids) };
      const responseId = await db.insertResponse({ panel_id: panelId, brain_id: brain.id, ...value, accuracy_snapshot: stats });
      await db.addEdges(
        value.cited_belief_ids.map((bid) => ({ from_type: 'RESPONSE', from_id: responseId, rel: 'CITES', to_type: 'BELIEF', to_id: bid }))
      );
      const byId = new Map(evidence.map((b) => [b.id, b]));
      done.push({
        brain_name: brain.name,
        ...value,
        citations: value.cited_belief_ids.map((id) => ({ id, quote: byId.get(id)?.quote ?? '' })),
      });
    } catch (e) {
      if (e instanceof LlmUnavailableError) throw e; // quota / AI not enabled: fail the whole panel with this message
      console.error(`Panel ${panelId}: brain ${brain.name} failed`, e);
      await db.insertResponse({ panel_id: panelId, brain_id: brain.id, error: truncate(e.message, 300), accuracy_snapshot: stats });
    }
  }

  if (!done.length) {
    await db.updatePanel(panelId, { status: 'error', error: 'No brain produced an answer.', model_info: usage });
    await setJob(`panel:${panelId}`, { status: 'error', done: total, total, step: 'No brain produced an answer.' });
    return;
  }

  await setJob(`panel:${panelId}`, { status: 'running', done: brains.length, total, step: 'Synthesising…' });
  let synthesis = null;
  try {
    const synthComplete = makeCompleter({ model: settings.synthesisModel, maxTokens: 4000, usage: usage.synthesis });
    const ids = makeAliases(done.flatMap((r) => r.cited_belief_ids), 'C');
    const aliasedDone = done.map((r) => ({ ...r, citations: r.citations.map((x) => ({ ...x, id: ids.alias(x.id) })) }));
    const { value: raw } = await callJson(
      synthComplete,
      buildSynthesisMessages(panel.question, panel.context_title, aliasedDone, mode),
      (r) => validateSynthesis(r, done.map((x) => x.brain_name), ids.aliases)
    );
    synthesis = { ...raw, risks: raw.risks.map((r) => ({ ...r, cited_belief_ids: ids.toReal(r.cited_belief_ids) })) };
  } catch (e) {
    console.error(`Panel ${panelId}: synthesis failed`, e);
    synthesis = { agreements: [], conflicts: [], joint_solution: '', questions_for_real_stakeholders: [], risks: [], error: 'Synthesis failed; brain answers are still shown.' };
  }
  await db.updatePanel(panelId, {
    status: 'done',
    synthesis,
    model_info: { brainModel: settings.brainModel, synthesisModel: settings.synthesisModel, usage },
  });
  await setJob(`panel:${panelId}`, { status: 'done', done: total, total, step: 'Done' });
}
