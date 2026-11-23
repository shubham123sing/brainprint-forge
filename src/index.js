// UI Kit resolvers (each must finish in < 25 s) + install trigger.
import Resolver from '@forge/resolver';
import * as svc from './service.js';
import * as db from './db/repo.js';
import { getConfluencePage, postConfluenceFooterComment, epicContext, createRiskIssue } from './atlassian/products.js';
import { panelToStorage, riskToAdf } from './core/format.js';
import { ALLOWED_MODELS } from './config.js';
import { REHEARSAL_LABEL } from './core/text.js';


const resolver = new Resolver();

/** Wrap every resolver: return {ok:true,data} or {ok:false,error}; never leak stack traces. */
function define(name, fn, { needsDb = true } = {}) {
  resolver.define(name, async (req) => {
    const accountId = req.context?.accountId;
    try {
      if (!accountId) return { ok: false, error: 'Please sign in.' };
      if (needsDb && !(await svc.ensureReady())) return { ok: false, settingUp: true, error: 'Setting up the database… try again in a few seconds.' };
      return { ok: true, data: await fn(req.payload ?? {}, accountId, req.context) };
    } catch (e) {
      if (!(e instanceof svc.UserError)) console.error(`resolver ${name} failed`, e);
      return { ok: false, error: e instanceof svc.UserError ? e.message : `Something went wrong: ${e.message}` };
    }
  });
}

// ---------- setup ----------
define(
  'bootstrap',
  async (_p, accountId) => ({
    ready: await svc.ensureReady(),
    accountId,
    settings: await svc.getSettings(),
    allowedModels: ALLOWED_MODELS,
    label: REHEARSAL_LABEL,
  }),
  { needsDb: false }
);
define('dbStatus', async () => db.tableCounts());
define('getSettings', async () => svc.getSettings());
define('saveSettings', async (p) => svc.saveSettings(p));
define('loadExamples', async (_p, accountId) => {
  await svc.setJob('seed', { status: 'queued' });
  await svc.enqueue({ type: 'SEED_EXAMPLES', accountId });
  return { queued: true };
});
define('getJob', async ({ key }) => {
  if (!/^(seed|cv:[\w-]+|panel:[\w-]+)$/.test(String(key))) throw new svc.UserError('Bad job key.');
  return svc.getJob(key);
});

// ---------- brains ----------
define('listBrains', async (_p, accountId) => svc.brainSummaries(accountId));
define('createBrain', async (p, accountId) => ({ id: await svc.createBrain(p, accountId) }));
define('getBrain', async ({ brainId }, accountId) => svc.brainDetail(brainId, accountId));
define('updateBrain', async ({ brainId, ...rest }, accountId) => svc.updateBrain(brainId, rest, accountId));
define('deleteBrain', async ({ brainId }, accountId) => svc.deleteBrain(brainId, accountId));
define('talk', async ({ brainId, text }, accountId) => svc.talk(brainId, text, accountId));
define('editBelief', async ({ beliefId, stance }, accountId) => svc.editBelief(beliefId, stance, accountId));
define('deleteBelief', async ({ beliefId }, accountId) => svc.removeBelief(beliefId, accountId));
define('quizNext', async ({ brainId }, accountId) => svc.quizNext(brainId, accountId));
define('quizAnswer', async ({ checkId, stance, reason }, accountId) => svc.quizAnswer(checkId, stance, reason, accountId));
define('startCrossValidation', async ({ brainId }, accountId) => {
  const detail = await svc.brainDetail(brainId, accountId);
  if (!detail.brain.editable) throw new svc.UserError('Only the owner can run this.');
  await svc.setJob(`cv:${brainId}`, { status: 'queued' });
  await svc.enqueue({ type: 'CROSS_VALIDATE', brainId });
  return { queued: true };
});

// ---------- Confluence: Ask the panel ----------
// The page id always comes from the server-side extension context, never from the client.
const pageIdOf = (ctx) => ctx?.extension?.content?.id;

define('pageContext', async (_p, accountId, ctx) => {
  const pageId = pageIdOf(ctx);
  if (!pageId) throw new svc.UserError('Open this from a Confluence page.');
  const page = await getConfluencePage(pageId);
  const latest = await db.latestPanelFor(String(pageId), accountId);
  return { pageId, title: page.title, chars: page.chars, preview: page.excerpt.slice(0, 600), latestPanelId: latest?.id ?? null };
});

define('startPagePanel', async ({ question, brainIds }, accountId, ctx) => {
  const pageId = pageIdOf(ctx);
  if (!pageId) throw new svc.UserError('Open this from a Confluence page.');
  const page = await getConfluencePage(pageId);
  return svc.startPanel(
    { contextType: 'confluence_page', contextId: pageId, contextTitle: page.title, excerpt: page.excerpt, question, brainIds },
    accountId
  );
});

define('getPanel', async ({ panelId }, accountId) => svc.panelResult(panelId, accountId));

define('postPageComment', async ({ panelId }, accountId, ctx) => {
  const result = await svc.panelResult(panelId, accountId);
  if (result.panel.status !== 'done') throw new svc.UserError('The panel has not finished yet.');
  if (result.panel.context_type !== 'confluence_page' || String(result.panel.context_id) !== String(pageIdOf(ctx)))
    throw new svc.UserError('This panel belongs to a different page.');
  return postConfluenceFooterComment(result.panel.context_id, panelToStorage(result));
});

// ---------- Jira: Epic pre-mortem ----------
const issueKeyOf = (ctx) => ctx?.extension?.issue?.key;

define('epicContext', async (_p, accountId, ctx) => {
  const key = issueKeyOf(ctx);
  if (!key) throw new svc.UserError('Open this from a Jira issue.');
  const epic = await epicContext(key);
  const latest = epic.isEpic ? await db.latestPanelFor(key, accountId) : null;
  return {
    key,
    isEpic: epic.isEpic,
    issueType: epic.issueType,
    summary: epic.summary,
    children: epic.children.length,
    latestPanelId: latest?.id ?? null,
  };
});

define('startEpicPanel', async ({ question, brainIds }, accountId, ctx) => {
  const key = issueKeyOf(ctx);
  const epic = await epicContext(key);
  if (!epic.isEpic) throw new svc.UserError('The pre-mortem runs on Epic issues.');
  return svc.startPanel(
    {
      contextType: 'jira_epic',
      contextId: key,
      contextTitle: `${key}: ${epic.summary}`,
      excerpt: epic.excerpt,
      question: question || 'Imagine this epic failed six months from now. Why did it fail?',
      brainIds,
    },
    accountId
  );
});

// Write action: only ever called from an explicit user click on "Create risk issues".
define('createRiskIssues', async ({ panelId, riskIndexes }, accountId, ctx) => {
  const result = await svc.panelResult(panelId, accountId);
  const key = issueKeyOf(ctx);
  if (result.panel.context_type !== 'jira_epic' || result.panel.context_id !== key) throw new svc.UserError('This panel belongs to a different epic.');
  const risks = result.panel.synthesis?.risks ?? [];
  const picked = [...new Set((riskIndexes ?? []).map(Number))].filter((i) => risks[i]).slice(0, 5);
  if (!picked.length) throw new svc.UserError('Tick at least one risk.');
  const epic = await epicContext(key);
  const quotesById = new Map(result.responses.flatMap((r) => r.citations.map((c) => [c.id, { brain_name: r.brain_name, quote: c.quote }])));
  const created = [];
  for (const i of picked) {
    const risk = risks[i];
    let quotes = risk.cited_belief_ids.map((id) => quotesById.get(id)).filter(Boolean);
    if (!quotes.length)
      quotes = result.responses.filter((r) => risk.brains.includes(r.brain_name)).flatMap((r) => r.citations.slice(0, 2).map((c) => ({ brain_name: r.brain_name, quote: c.quote })));
    const issue = await createRiskIssue({ epic, summary: risk.title, descriptionAdf: riskToAdf(risk, quotes, key, panelId) });
    const responseIds = result.responses.filter((r) => risk.brains.includes(r.brain_name)).map((r) => r.id);
    await db.addEdges(responseIds.map((rid) => ({ from_type: 'RISK_ISSUE', from_id: issue.key, rel: 'DERIVED_FROM', to_type: 'RESPONSE', to_id: rid })));
    created.push({ ...issue, title: risk.title });
  }
  return { created };
});

export const handler = resolver.getDefinitions();

/** Install/upgrade trigger: create the schema in the background. */
export async function onInstall() {
  await svc.enqueue({ type: 'MIGRATE' });
}
