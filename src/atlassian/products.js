// Confluence + Jira REST helpers. Always called as the user (asUser) so the app never reads or
// writes anything the user could not. Paths: see docs/VERIFIED.md (V3, V4).
import api, { route } from '@forge/api';
import { adfToText, storageToText, truncate } from '../core/text.js';
import { EXCERPT_CHARS } from '../core/panel.js';

async function ok(res, what) {
  if (res.ok) return res.status === 204 ? null : res.json();
  const body = await res.text().catch(() => '');
  const err = new Error(`${what} failed (${res.status}): ${truncate(body, 300)}`);
  err.status = res.status;
  throw err;
}

// ---------------- Confluence ----------------
export async function getConfluencePage(pageId) {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, {
    headers: { Accept: 'application/json' },
  });
  const page = await ok(res, 'Reading the page');
  const text = storageToText(page?.body?.storage?.value ?? '');
  return { id: String(page.id), title: page.title ?? '', excerpt: truncate(text, EXCERPT_CHARS), chars: text.length };
}

export async function postConfluenceFooterComment(pageId, storageHtml) {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/footer-comments`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageId: String(pageId), body: { representation: 'storage', value: storageHtml } }),
  });
  const c = await ok(res, 'Posting the comment');
  return { id: c?.id, link: c?._links?.webui ? `${c?._links?.base ?? ''}${c._links.webui}` : null };
}

// ---------------- Jira ----------------
export async function getJiraIssue(key) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${key}?fields=summary,description,issuetype,project`, { headers: { Accept: 'application/json' } });
  const issue = await ok(res, 'Reading the issue');
  const f = issue.fields ?? {};
  const isEpic = f.issuetype?.hierarchyLevel === 1 || /^epic$/i.test(f.issuetype?.name ?? '');
  return {
    key: issue.key,
    id: issue.id,
    summary: f.summary ?? '',
    description: adfToText(f.description),
    isEpic,
    issueType: f.issuetype?.name ?? '',
    projectKey: f.project?.key,
    projectId: f.project?.id,
  };
}

export async function getChildIssues(epicKey, max = 30) {
  const jql = `parent = "${epicKey}" ORDER BY created ASC`;
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/search/jql?jql=${jql}&fields=summary,status&maxResults=${max}`, {
      headers: { Accept: 'application/json' },
    });
  const data = await ok(res, 'Reading child issues');
  return (data.issues ?? []).map((i) => ({ key: i.key, summary: i.fields?.summary ?? '', status: i.fields?.status?.name ?? '' }));
}

export async function epicContext(epicKey) {
  const epic = await getJiraIssue(epicKey);
  const children = epic.isEpic ? await getChildIssues(epicKey) : [];
  const excerpt = truncate(
    [
      `Epic ${epic.key}: ${epic.summary}`,
      epic.description ? `Description:\n${epic.description}` : '',
      children.length ? `Child issues:\n${children.map((c) => `- ${c.key} ${c.summary} (${c.status})`).join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    EXCERPT_CHARS
  );
  return { ...epic, children, excerpt };
}

async function pickIssueType(projectKey) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, { headers: { Accept: 'application/json' } });
  const data = await ok(res, 'Reading issue types');
  const types = (data.issueTypes ?? data.values ?? []).filter((t) => !t.subtask);
  return (
    types.find((t) => /^risk$/i.test(t.name)) ??
    types.find((t) => /^task$/i.test(t.name)) ??
    types.find((t) => (t.hierarchyLevel ?? 0) === 0) ??
    types[0]
  );
}

/** Create a risk issue under the epic. Falls back to an issue link if the parent field is rejected. */
export async function createRiskIssue({ epic, summary, descriptionAdf }) {
  const type = await pickIssueType(epic.projectKey);
  if (!type) throw new Error('No usable issue type in this project.');
  const base = {
    project: { key: epic.projectKey },
    issuetype: { id: type.id },
    summary: truncate(`[Risk] ${summary}`, 250),
    description: descriptionAdf,
    labels: ['brainprint-risk'],
  };
  const create = (fields) =>
    api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
  let res = await create({ ...base, parent: { key: epic.key } });
  let linked = false;
  if (res.status === 400) {
    res = await create(base);
    linked = true;
  }
  const issue = await ok(res, 'Creating the risk issue');
  if (linked) {
    await api
      .asUser()
      .requestJira(route`/rest/api/3/issueLink`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: issue.key }, outwardIssue: { key: epic.key } }),
      })
      .catch(() => null);
  }
  return { key: issue.key, id: issue.id, issueType: type.name, linkedInsteadOfParent: linked };
}

export async function postJiraComment(issueKey, adf) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adf }),
  });
  const c = await ok(res, 'Posting the comment');
  return { id: c?.id, link: null };
}
