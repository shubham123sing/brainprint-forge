# Verified Atlassian APIs

All pages read on **2026-11-23**. "Status" says whether the shape used in code was read from
the docs (Verified) or still needs a live check on a dev site (To confirm on deploy).

| # | Item | Finding used in code | Source | Status |
|---|------|----------------------|--------|--------|
| V1a | `confluence:contentBylineItem` | Required `key`, `title`; `resource` + `render: native` for UI Kit; optional `tooltip`, `icon`, `resolver: {function}`, `viewportContainer` | https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-byline-item/ | Verified |
| V1b | `confluence:globalPage` | Required `key`, `title`, `route` (`^[0-9a-z-]+$`); URL `/apps/:appId/:envId/:route` | https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-global-page/ | Verified (no YAML example on page) |
| V1c | `jira:issuePanel` | Required `key`, `title`, **`icon`**; `resource`, `resolver`, `render: native` | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/ | Verified |
| V1d | UI Kit resources | `resources: - key: x, path: src/frontend/x.jsx` (standard UI Kit template layout) | forge create UI Kit template | To confirm on deploy (`forge lint`) |
| V2 | `@forge/sql` | `import { sql, migrationRunner } from '@forge/sql'`; `sql.prepare(q).bindParams(...).execute()` → `{ rows }`; `sql.executeRaw(q)`; `migrationRunner.enqueue(name, ddl).run()`; manifest `sql: - key: main, engine: mysql`; migrations recommended from a consumer triggered by `avi:forge:installed:app` / `avi:forge:upgraded:app` | https://developer.atlassian.com/platform/forge/storage-reference/sql-api/ , .../sql-api-schema/ , .../manifest-reference/modules/sql/ | Verified |
| V2b | SQL limits | SELECT 5 s, DDL 25 req/min, 200 tables, no FKs | https://developer.atlassian.com/platform/forge/storage-reference/sql/ | Verified |
| LLM | `@forge/llm` | `import { chat } from '@forge/llm'`; `chat({model, messages, max_completion_tokens})` → `choices[0].message.content`, `usage`; manifest `llm: - key, model: [claude]` | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/ | Verified |
| LLM2 | Models | `claude-haiku-5-5`, `claude-sonnet-5-5` active. **Both reject `temperature` and `top_p`** — never sent | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/ | Verified |
| V7 | LLM enablement and price | Enabled by the `llm` manifest module (major-version upgrade, admin approves at install). No free quota, billed to developer. Credits $0.10 in / $0.50 out; Haiku 5.5 = 5 credits per 1M in and out; Sonnet 5.5 = 20 credits per 1M | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/ | Verified |
| Async | `@forge/events` | `new Queue({key}).push({ body })` (body wrapper required); consumer `queue` + `function`; handler `export async function handler(event, context)` reads `event.body`; `timeoutSeconds` on the `function` module (max 900) | https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/ | Verified |
| Rovo agent | `rovo:agent` | `key`, `name` ≤ 30, `description`, `icon`, `prompt` (inline or `resource:<key>;<path>`), `conversationStarters`, `actions`, `skills` (Preview) | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ | Verified |
| V11 | Prompt resource | `prompt: resource:<key>;<relative path>` **needs a `resources:` entry** and Forge CLI ≥ 10.6.0 | same | Verified |
| Action | `action` | `key, name, function, actionVerb, description, inputs{name:{title,type,required,description}}`; handler `(payload, context)`; `payload.context.confluence.contentId`, `payload.context.jira.issueKey`; never trust inputs for auth | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ | Verified |
| Skill | `rovo:skill` (Preview) | `key, source.dir, dependencies.tools`; SKILL.md frontmatter `name` (= dir name), `description` ≤ 1024, `allowed-tools` must list the dependency tools | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ | Verified |
| Bridge | `rovo` | `import { rovo } from '@forge/bridge'`; `rovo.open({type:'forge', agentName, agentKey, prompt})`; `rovo.isEnabled()` | https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/ | Verified |
| V5 | Product fetch | `import api, { route } from '@forge/api'`; `api.asUser()` / `api.asApp()` `.requestJira(route\`...\`)`; `asUser()` only in UI-invoked contexts | https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/ | Verified |
| V3 | Confluence REST v2 | `GET /wiki/api/v2/pages/{id}?body-format=storage` (scope `read:page:confluence`); `POST /wiki/api/v2/footer-comments` `{pageId, body:{representation:'storage', value}}` (scope `write:comment:confluence`) | https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-comment/ (docs page truncated when fetched) | **To confirm on deploy** |
| V4 | Jira REST v3 | `GET /rest/api/3/issue/{key}?fields=summary,description,issuetype`; `GET /rest/api/3/search/jql` for children (`parent = KEY`); `POST /rest/api/3/issue`; `POST /rest/api/3/issue/{key}/comment` (ADF); scopes `read:jira-work`, `write:jira-work` | Jira Cloud REST v3 reference | **To confirm on deploy** |
| V8/V9 | Distribution | `forge deploy -e production`, `forge install -e production`; share link from developer console → Distribution | https://developer.atlassian.com/platform/forge/distribute-your-apps/ | To confirm in console |
| V10 | `rovo:mcp` | Preview; not used in this build | — | Skipped |

## Deliberate choices that follow from the above
- No `temperature`/`top_p` anywhere (both default models reject them).
- Migrations run from the `brainprint-jobs` consumer (job type `MIGRATE`), enqueued by an
  install/upgrade trigger **and** lazily by the first resolver call (guarded by a KVS flag).
- All modules and scopes are declared from the first deploy, so judges never face a second
  major-version approval.
