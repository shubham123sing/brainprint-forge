# Codegeist 2026 submission texts: BrainPrint Panel

**Category:** Apps for Business Teams
**Bonus:** Best Agents – Rovo/Assignable agents (a submission can win at most one bonus)

## Tagline
Rehearse your stakeholder review before the meeting. A panel of evidence-grounded role-brains
reacts to your Confluence page or Jira epic, cites its sources and shows its accuracy.

## Description
**Problem.** A PRD, RFC or epic goes to review, and Finance, Security, Support or the customer
raise their objections late. Atlassian's Pre-mortem play addresses this, but it needs 3–11 people
and about an hour.

**Who it is for.** Product managers, team leads and decision owners in business teams who want to
prepare for a review with Finance, Security, Legal, Support, HR and customer stakeholders.

**What it does.**
- *Brain Library* (Confluence/Jira global page). Teams build role "brains" by talking as the role.
  Every belief is stored with the exact quote it came from, which is checked in code. Brains have
  an owner, a version and a review-by date.
- *Quiz.* A brain commits a prediction before the user answers. Accuracy is tracked against a
  majority baseline, and 4-fold cross-validation can be run on demand. Weak brains are flagged.
- *Ask the panel* (Confluence byline). 2–5 brains read the page. Each answers in its own voice and
  cites only beliefs the server gave it. A synthesis shows agreements, conflicts, a joint solution
  and the questions to ask the real stakeholders. The result can be posted as a labelled page
  comment.
- *Epic pre-mortem* (Jira issue panel). "Imagine this epic failed. Why?" The risks found become
  Jira issues on an explicit click, each listing the brains and quotes behind it.
- *BrainPrint Panel Rovo agent.* The same features in Rovo Chat through 6 actions and a reusable
  skill.

**Honest by design.** Brains are role personas, never models of named colleagues. A "self" brain is
created and owned by that person. Every output says "Rehearsal, not a substitute for asking the
real people."

## How it meets the technology requirement
- Built from scratch as a Forge app (`manifest.yml`) after Oct 27, 2026.
- Forge modules: `confluence:globalPage`, `confluence:contentBylineItem`, `jira:issuePanel`,
  `jira:globalPage`, `rovo:agent`, 6 × `action`, `rovo:skill`, `consumer` (async queue),
  `trigger`, `sql`, `llm`.
- Forge LLMs (Claude Haiku 5.5 per brain, Sonnet 5.5 for synthesis), Forge SQL (a belief graph of 8
  tables with an `edge` table), Forge KVS, and async events.
- Runs entirely on Atlassian infrastructure: no external backend, no egress, no API keys.

## Bonus write-up: Best Agents
The **BrainPrint Panel** agent (`rovo:agent`, key `brainprint-panel`) is a rehearsal assistant
that gets all of its facts from actions and never from its own knowledge:

| Action | Verb | Purpose |
|--------|------|---------|
| list-brains | GET | Brains with accuracy, baseline, check count and weak flag |
| get-brain-beliefs | GET | Top beliefs of one brain, with verbatim quotes, optionally by topic |
| start-panel | TRIGGER | Queue a panel on the page or epic in context and return a panelId |
| get-panel-result | GET | Status, or the full result with cited quotes and synthesis |
| post-panel-comment | CREATE | Post the result to the page or issue, only on explicit request |
| predict-stance | GET | One brain's predicted stance on a statement, with the quotes used, stored nowhere |

The actions are reusable. They are small, typed, context-aware (`payload.context.confluence` or
`.jira`), and they authorise from the platform context, never from LLM-extracted inputs. The
`ask-stakeholder-panel` **rovo:skill** packages the start → wait → report workflow so other agents
can use it. Panels run longer than the 55 s action limit, so the agent starts a queued job and
fetches the result later; it never pretends the panel finished. Agents started by Automation skip
the write actions, as the platform requires.

**Try it:** Rovo Chat → BrainPrint Panel → "Which brains do we have, and how accurate are they?",
then on a Confluence page "Ask the stakeholder panel about this page".

## Existing project note
BrainPrint began as a Next.js + graph-database prototype (github.com/shubham123sing/brainprint).
For Codegeist 2026 it was rebuilt from scratch as a Forge app after Oct 27, 2026 (manifest +
modules; see the dated commits).

## Checklist
- [x] `forge deploy -e production`; share link created (INSTALL_LINK.txt, kept out of git)
- [ ] Installed from the link on a second, clean site; full demo run there
- [ ] Video < 5 min (target 4:30), public on YouTube, English, with the Rovo segment
- [ ] README judge steps pasted into the Devpost "installation instructions" field
- [ ] Submitted by Dec 21 IST (deadline Dec 22, 12:00 pm PT)
