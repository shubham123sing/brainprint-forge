// Rovo action handlers (each < 55 s). Inputs are LLM-extracted: never used for authorization.
import * as svc from './service.js';
import * as db from './db/repo.js';
import { getConfluencePage, epicContext, postConfluenceFooterComment, postJiraComment } from './atlassian/products.js';
import { panelToStorage, panelToAdf, panelToRovo } from './core/format.js';
import { accuracyLine } from './core/accuracy.js';
import { REHEARSAL_LABEL } from './core/text.js';

// The invoking user comes from the platform context, never from inputs. (V5: confirm on deploy.)
function accountOf(payload, context) {
  return context?.principal?.accountId ?? context?.accountId ?? payload?.context?.principal?.accountId ?? null;
}

function wrap(fn) {
  return async (payload, context) => {
    const accountId = accountOf(payload, context);
    try {
      if (!accountId) return { error: 'Could not identify the user for this request.' };
      if (!(await svc.ensureReady())) return { error: 'BrainPrint is still setting up its database. Try again in a minute.' };
      return await fn(payload ?? {}, accountId);
    } catch (e) {
      if (!(e instanceof svc.UserError)) console.error('action failed', e);
      return { error: e instanceof svc.UserError ? e.message : `BrainPrint error: ${e.message}` };
    }
  };
}

async function brainByName(name, accountId) {
  const n = String(name ?? '').trim().toLowerCase();
  const all = await svc.brainSummaries(accountId);
  const hit = all.find((b) => b.name.toLowerCase() === n) ?? all.find((b) => b.name.toLowerCase().includes(n));
  if (!hit) throw new svc.UserError(`No brain called "${name}". Available: ${all.map((b) => b.name).join(', ') || 'none'}.`);
  return hit;
}

export const listBrains = wrap(async (_p, accountId) => {
  const brains = await svc.brainSummaries(accountId);
  return {
    brains: brains.map((b) => ({
      name: b.name,
      kind: b.kind,
      beliefs: b.beliefs,
      accuracy: b.stats.accuracy,
      baseline: b.stats.baseline,
      checks: b.stats.checks,
      weak: b.stats.weak,
      summary: accuracyLine(b.stats),
      review: b.review,
    })),
    note: brains.length ? REHEARSAL_LABEL : 'No brains yet. Open the BrainPrint Brain Library and click "Load example brains".',
  };
});

export const getBrainBeliefs = wrap(async ({ brainName, topic }, accountId) => {
  const b = await brainByName(brainName, accountId);
  const all = await db.listBeliefs(b.id, 300);
  const t = String(topic ?? '').trim().toLowerCase();
  const filtered = t ? all.filter((x) => `${x.topic} ${x.statement} ${x.quote}`.toLowerCase().includes(t)) : all;
  const top = [...filtered].sort((x, y) => y.strength - x.strength).slice(0, 10);
  return {
    brain: b.name,
    kind: b.kind,
    accuracy: accuracyLine(b.stats),
    beliefs: top.map((x) => ({ statement: x.statement, stance: x.stance, strength: x.strength, topic: x.topic, quote: x.quote })),
  };
});

export const startPanel = wrap(async (payload, accountId) => {
  const ctx = payload.context ?? {};
  const names = String(payload.brainNames ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const brainIds = [];
  for (const n of names) brainIds.push((await brainByName(n, accountId)).id);
  let target;
  if (ctx.confluence?.contentId) {
    const page = await getConfluencePage(ctx.confluence.contentId);
    target = { contextType: 'confluence_page', contextId: page.id, contextTitle: page.title, excerpt: page.excerpt };
  } else if (ctx.jira?.issueKey) {
    const epic = await epicContext(ctx.jira.issueKey);
    target = { contextType: epic.isEpic ? 'jira_epic' : 'rovo', contextId: epic.key, contextTitle: `${epic.key}: ${epic.summary}`, excerpt: epic.excerpt };
  } else {
    throw new svc.UserError('Open a Confluence page or Jira epic first, then ask me again (or use the "Ask the panel" button on the page).');
  }
  const { panelId, brains } = await svc.startPanel({ ...target, question: payload.question, brainIds }, accountId);
  return { panelId, brains, about: target.contextTitle, message: 'Panel started; ask me for the result in ~30-90 seconds.' };
});

export const getPanelResult = wrap(async ({ panelId }, accountId) => {
  const result = await svc.panelResult(String(panelId ?? '').trim(), accountId);
  if (result.panel.status !== 'done')
    return { panelId, status: result.panel.status, progress: result.progress?.step ?? null, message: 'Still running. Check again shortly.' };
  return panelToRovo(result);
});

export const postPanelComment = wrap(async ({ panelId }, accountId) => {
  const result = await svc.panelResult(String(panelId ?? '').trim(), accountId);
  if (result.panel.status !== 'done') throw new svc.UserError('The panel has not finished yet.');
  const posted =
    result.panel.context_type === 'confluence_page'
      ? await postConfluenceFooterComment(result.panel.context_id, panelToStorage(result))
      : await postJiraComment(result.panel.context_id, panelToAdf(result));
  return { posted: true, on: result.panel.context_title, link: posted.link, label: REHEARSAL_LABEL };
});

export const predictStance = wrap(async ({ brainName, statement }, accountId) => {
  const s = String(statement ?? '').trim();
  if (!s) throw new svc.UserError('Give me a statement to predict.');
  const b = await brainByName(brainName, accountId);
  const p = await svc.predictOne(b.id, s, accountId);
  return {
    brain: b.name,
    statement: s,
    predicted_stance: p.stance,
    accuracy: accuracyLine(b.stats),
    weak: b.stats.weak,
    quotes_used: p.used.map((x) => x.quote),
    note: 'Prediction only; nothing was stored. ' + REHEARSAL_LABEL,
  };
});
