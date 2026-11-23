# BrainPrint Panel

A Forge app for Confluence, Jira and Rovo. Teams build stakeholder **brains** ("Finance approver",
"Security reviewer", "Support lead", "Enterprise customer") by talking *as* that role. Every
belief is stored with the exact words it came from, and every brain is scored on predictions it
commits to **before** the answer is revealed, against a majority baseline.

On any Confluence page, **Ask the panel** puts the page in front of 2–5 brains. Each one answers in
its own voice and cites its stored beliefs. A synthesis then shows where they agree, where they
clash, a joint solution, and the questions to ask the real people. On a Jira epic, **Epic
pre-mortem** does the same and can turn the risks into Jira issues. The **BrainPrint Panel** Rovo
agent offers the same features in Rovo Chat.

> Rehearsal, not a substitute for asking the real people.

Everything runs on Forge: Forge LLMs (Claude) for language, Forge SQL for the belief graph, Forge
KVS and an async queue for jobs. No data leaves Atlassian, and the app has no egress.

---

## For judges: install and try it (about 5 minutes)

1. **Install** with the installation link from the Devpost submission. Pick your Confluence + Jira
   site. Approve the requested permissions, including **AI (Forge LLMs)**: the app needs it to
   extract beliefs and run panels.
2. **Open the Brain Library**. In Confluence, go to **Apps → BrainPrint Brain Library**. (It is
   also under **Apps** in Jira.) On first open it spends up to a minute creating its database
   tables.
3. Click **Load example brains**. (Confluence and Jira keep separate brain libraries, because Forge
   gives each product install its own storage. Load the examples once in each, either from the
   library or from the button shown in an empty panel.) This creates 4 role brains from bundled
   scripted answers. Each
   one is labelled "example · scripted". Each is then measured with 4-fold cross-validation in the
   background, which takes about a minute, and its accuracy-vs-baseline badge fills in.
4. **Talk as a brain**. Open *Finance approver* → **Talk**, type a few sentences in that voice and
   save. The new beliefs appear with their verbatim quote highlighted inside your message. Any
   belief whose quote is not literally in your text is dropped and counted.
5. **Quiz**. Open the **Quiz** tab → *Start quiz*. The brain locks a prediction, then you answer
   and it reveals whether it was right, which beliefs it used, and the updated accuracy.
6. **Ask the panel**. Open any Confluence page (a PRD, RFC or decision page works best; the sample
   below works too). Click **Ask the panel** in the page byline, keep the 4 pre-selected brains, and
   click **Ask the panel**. After about 30–90 s you get one card per brain plus the synthesis. Then
   click **Post as page comment**.
7. **Epic pre-mortem**. Open a Jira **Epic**. In the **Epic pre-mortem** panel, run it, tick some
   risks, and click **Create risk issues**. Each issue lists the brains and quotes behind it.
8. **Rovo** (if Rovo is enabled on your site). Open Rovo Chat → agent **BrainPrint Panel**. Try:
   *"Which brains do we have, and how accurate are they?"*. Then, on a page: *"Ask the stakeholder
   panel about this page"*. Then *"Get the result"*, then *"Post it as a comment"*.

### Sample PRD page text (paste into a new Confluence page)

> **PRD: AI meeting summaries for enterprise workspaces.** We will add AI-generated summaries to
> every recorded meeting, on by default for all users from 1 March. Summaries are produced by a
> third-party AI service under our existing vendor contract. Pricing: included in the Enterprise
> plan for year one; a $4/user/month add-on from year two. Support will publish help articles in
> the week after launch. Rollout is to all customers at once to keep the launch simple.

---

## What makes it more than a wrapper

| Guarantee | Where it is enforced |
|-----------|----------------------|
| Every belief has a quote that appears verbatim in its source message (normalised substring match) | `src/core/beliefs.js` → `validateExtraction`, also applied to the example data |
| Panel answers can cite only belief ids the server supplied for that call | `src/core/panel.js` → `validatePanelAnswer` / `validateSynthesis`, `filterIds` |
| Predictions are stored *before* the answer and hidden until reveal | `quizNext` / `quizAnswer` in `src/service.js` |
| Accuracy is shown against a majority baseline; < 5 checks or ≤ baseline is marked "weak / unproven" | `src/core/accuracy.js` |
| Cross-validation predicts held-out answers without the held-out beliefs | `crossValidate` (tested in `test/core.test.js`) |
| At most 6 LLM calls per panel (≤ 5 brains + 1 synthesis) | `MAX_BRAINS`, `runPanel` in `src/consumer.js` |
| Brains are roles by default; a "self" brain is owned and editable only by its creator | `canEdit` / `canView` in `src/service.js` |
| Every output carries "Rehearsal, not a substitute for asking the real people." | UI, comments, Rovo prompt and action results |

## Architecture

```
UI Kit (library / byline / issue panel) ──invoke──▶ resolvers (src/index.js, < 25 s)
Rovo agent ──▶ action functions (src/actions.js, < 55 s)
         └─ slow work ─▶ Queue "brainprint-jobs" ─▶ consumer (src/consumer.js, 900 s)
                                                     ├─ MIGRATE, SEED_EXAMPLES, CROSS_VALIDATE
                                                     └─ PANEL: per-brain Haiku calls → Sonnet synthesis
Forge SQL: brain, message, belief, probe, check_run, panel, response, edge (graph relations)
Forge KVS: settings, job progress, schema version
```

The UI polls `getPanel` every 2 s. Page and issue reads and writes use `api.asUser()`, so the app
never sees or changes anything the user could not.

## Developer setup

Requires Node 22 or 24 and the Forge CLI (`npm i -g @forge/cli`).

```powershell
npm install
npm test
forge login
forge register
forge lint
forge deploy
forge install
```

- `forge register` replaces the placeholder `app.id` in `manifest.yml` with your own app id.
- Every module and scope (including `sql` and `llm`) is declared from the first deploy. Adding
  them later would force a major-version admin approval on every site.
- For judges: `forge deploy -e production`, then create a share link in the developer console
  (Distribution). Test that link on a second, clean site before submitting.
- Change the default models in `src/config.js`, or at run time in the library's Settings.

## Honest scope

- The brains are role personas built from what people typed, or scripted examples. They are not
  models of real colleagues. The bundled example brains are clearly labelled as scripted.
- Accuracy is measured on small numbers of checks, so the UI shows the check count and flags
  brains that do not beat the baseline.
- Forge LLM usage is billed to the app developer, including on judges' sites. The defaults use
  Haiku per brain and one Sonnet synthesis call per panel.
