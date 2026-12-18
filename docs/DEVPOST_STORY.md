## Inspiration

A PRD, an RFC or an epic goes to review, and the hardest objections arrive late. Security asks where the data goes after the build is done. Finance asks about year-two cost at launch. Support discovers the feature the week it ships. Atlassian's own **Pre-mortem play** is the right ritual for this, but it needs 3–11 people and about an hour, so most teams skip it.

We wanted that rehearsal available **before** the meeting, in minutes, inside Confluence and Jira. And we wanted it to be honest. Synthetic personas are easy to fake and hard to trust, so every claim BrainPrint Panel makes has to point to evidence, and every brain has to show how often it is actually right.

## What it does

**BrainPrint Panel** lets a team build stakeholder **role-brains**, such as *Finance approver*, *Security reviewer*, *Support lead* or *Enterprise customer*, and then rehearse a review with them.

- **Brain Library (Confluence / Jira global page).** You build a brain by *talking as the role*. Each message is turned into beliefs, and every belief keeps the **verbatim quote** it came from, highlighted in your own words. The code checks that the quote really appears in the text. If it doesn't, the belief is dropped. Brains have an owner, a version and a review-by date.
- **Measured, not guessed.** In the **Quiz**, the brain *locks a prediction before you answer*, then it is revealed. Every brain shows **accuracy against a majority baseline**, and you can run **4-fold cross-validation** on demand. A brain with fewer than 5 checks, or one that doesn't beat the baseline, is flagged **weak / unproven** on screen. In our demo, *Support lead* sits at 50% vs a 50% baseline, and we show that rather than hide it.
- **Ask the panel (Confluence byline).** On any page, 2–5 brains read it and answer in their own voice. Each one **cites only beliefs the server gave it**, and the citations are filtered in code. A synthesis then shows **where they agree, where they clash, a joint solution, and the questions to ask the real stakeholders**. One click posts it as a page comment.
- **Epic pre-mortem (Jira issue panel).** *"Imagine this epic failed. Why?"* The panel reads the epic and its child issues. The risks it finds become **Jira issues on an explicit click**, and each issue lists the brains and the exact quotes behind it.
- **BrainPrint Panel Rovo agent.** The same features in Rovo Chat, through **6 Forge actions** (`list-brains`, `get-brain-beliefs`, `start-panel`, `get-panel-result`, `post-panel-comment`, `predict-stance`) and a reusable **`rovo:skill`** (`ask-stakeholder-panel`). The agent starts a panel, says honestly that it is running, fetches the result later, and quotes stored beliefs exactly.

Every output carries the same label: **"Rehearsal, not a substitute for asking the real people."**

## How we built it

Everything runs on **Atlassian Forge**. There is no external backend, no egress and no API keys, and the app is eligible for *Runs on Atlassian*.

- **UI Kit** surfaces: `confluence:globalPage`, `confluence:contentBylineItem`, `jira:issuePanel`, `jira:globalPage`.
- **Forge LLMs**: Claude Haiku for each brain's answer, and one Claude Sonnet call for the synthesis. That is at most **6 LLM calls per panel** (5 brains + 1 synthesis), which keeps cost predictable.
- **Forge SQL** holds a small **belief graph**: `brain`, `belief` (with its verbatim quote), `message`, `probe`, `check_run`, `panel`, `response`, plus an `edge` table (`HOLDS`, `SUPPORTED_BY`, `CITES`, `DERIVED_FROM`…). Migrations run from an install trigger through the queue.
- **Async events**: UI resolvers must answer in 25 s, but a panel takes 30–90 s. So the UI queues a job, a consumer (900 s timeout) runs the brains one after another and writes progress to **Forge KVS**, and the UI polls every 2 s.
- **Reads and writes as the user** (`api.asUser()`), so the app never sees or changes anything the user couldn't.
- The core logic (quote check, citation filtering, baseline, cross-validation folds, JSON validation) is pure JavaScript with **39 Jest tests**.

## The math behind "measured, not guessed"

For a brain with \\( n \\) resolved checks, where each check is a prediction \\( \hat{y}_i \\) committed **before** the real answer \\( y_i \in \{\text{agree}, \text{neutral}, \text{disagree}\} \\) is revealed:

$$
\text{accuracy} = \frac{1}{n}\sum_{i=1}^{n} \mathbf{1}\left[\hat{y}_i = y_i\right]
\qquad
\text{baseline} = \max_{s}\ \frac{1}{n}\sum_{i=1}^{n} \mathbf{1}\left[y_i = s\right]
$$

The baseline is what you would score by always guessing that brain's most common stance. A brain is flagged **weak / unproven** when

$$
n < 5 \quad \lor \quad \text{accuracy} \le \text{baseline}
$$

**4-fold cross-validation.** A brain's answered probes are split into \\( k = 4 \\) folds \\( F_1,\dots,F_4 \\). Fold \\( F_j \\) is predicted using only the beliefs that did **not** come from \\( F_j \\), and its baseline is the majority stance of the training folds \\( \bigcup_{m \ne j} F_m \\). So a brain can't "remember" the answer it is being tested on.

**Grounding constraints**, enforced in code rather than in the prompt:

- A belief \\( b \\) with quote \\( q_b \\), extracted from message \\( M \\), is kept only if \\( \text{norm}(q_b) \subseteq \text{norm}(M) \\), a normalised substring match.
- A panel answer that was given evidence set \\( E \\) keeps only the citations \\( C \cap E \\). Invented IDs are dropped.

**Cost bound.** With at most 5 brains and one synthesis, every panel run makes

$$
\#\text{LLM calls} \le 5 + 1 = 6
$$

In our demo the measured results were Security reviewer \\( 75\% \\) vs a \\( 58\% \\) baseline, Finance approver \\( 69\% \\) vs \\( 46\% \\), Enterprise customer \\( 67\% \\) vs \\( 42\% \\), and Support lead \\( 50\% \\) vs \\( 50\% \\), so Support lead is flagged **weak**. Each brain had 12–13 checks.

## Challenges we ran into

- **Truncated JSON from the model.** Citing long database IDs (36-character UUIDs) made answers hit the token limit mid-JSON, and the synthesis failed. We now give the model short aliases (`B1`, `C2`…) and map them back in code. This is cheaper, and the model can still only cite evidence the server supplied.
- **Separate storage per product.** Forge gives the Jira and Confluence installs their own databases, so brains created in Jira didn't exist in Confluence. We added a one-click "Load example brains" right inside an empty panel, and documented it for judges.
- **Long-running AI inside short function limits.** We designed around the queue from day one and declared every module and scope before the first deploy, so judges never face a second admin approval.
- **Keeping it honest.** It is tempting to show only the brains that look good. We decided the weak badge, the "no beliefs were relevant; the brain guessed" message, and the rehearsal label are part of the product.

## Accomplishments that we're proud of

- An AI feature you can **audit**: every sentence a brain says can be traced to a stored quote, and every brain has a score you can check.
- A complete flow inside Atlassian: brain → quiz → page panel → page comment → epic pre-mortem → Jira risk issues → Rovo agent. It is tested live on a Confluence + Jira + Rovo site.

## What we learned

- Grounding plus measurement does more for trust than a better prompt.
- Forge's async queue, Forge SQL and Forge LLMs are enough to build a real, self-contained AI product with no infrastructure of our own.
- Small, honest UI details (the baseline, the check count, the weak flag) change how people read AI output.

## What's next for BrainPrint Panel

- Sharing brains across Jira and Confluence with Teamwork Graph context.
- Self-brains that people opt into for themselves, with consent-first controls.
- Panels that compare a page against its earlier versions, to see whether stakeholder concerns were addressed.

*BrainPrint began as a Next.js + graph-database prototype. For Codegeist 2026 it was rebuilt from scratch as a Forge app after Oct 27, 2026. The demo uses **Halden Works**, a fictional company with synthetic data.*
