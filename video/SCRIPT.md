# BrainPrint Panel — demo video script (target 4:30)

Scenario: **Halden Works** (a fictional company with synthetic data), a 300-person B2B SaaS
company. Its product manager is preparing the **"Bulk Data Export API — v1 PRD"** for review.

## How to record your voice (please read)
- Record each line below as its **own file**, named exactly like the line ID: `L01.m4a`,
  `L02.m4a`, … (.mp3, .wav and .m4a all work). A phone voice-memo app is fine.
- Use a quiet room, hold the phone about 20 cm from your mouth, and speak **slowly and clearly**.
  Leave about 1 second of silence before and after each line.
- If you make a mistake, just record that line again. Don't speed up to fit the time; I'll handle
  the timing.
- Put all the files in: `C:\Users\shubh\OneDrive\Desktop\code\brainprint-forge\video\voice\`
- Tip: read each line out loud twice before you record it. The video is in English (a rule
  requirement), but an Indian accent is completely fine. Clarity matters more than the accent.

---

## Scene 1 · Cold open (0:00–0:20) · on screen: the panel result on the PRD, zoom on a cited quote
**L01** — Your product spec is about to go to Security, Finance, Support and your biggest customer.
What will they say?

**L02** — BrainPrint Panel tells you before you ask, and shows you the exact words every
prediction is based on.

## Scene 2 · Problem and audience (0:20–0:40) · on screen: Jira epic waiting for sign-off
**L03** — Business teams lose days waiting for sign-offs, and the hardest objections usually come
late. A security concern after the build. A pricing question at launch.

**L04** — Atlassian's own pre-mortem play needs up to eleven people and an hour. We wanted that
rehearsal in minutes, without a meeting.

## Scene 3 · Build a brain (0:40–1:15) · on screen: Brain Library → Finance approver → Talk
**L05** — It starts in the Brain Library. A brain is a stakeholder role, like Finance approver or
Security reviewer. Never a copy of a named colleague.

**L06** — You build it by talking as that role. Every belief it learns is stored with the exact
quote it came from, and the code checks that the quote really appears in what you typed. If it
doesn't, the belief is dropped.

## Scene 4 · Measured, not guessed (1:15–1:50) · on screen: Quiz predict-then-reveal, then accuracy badges
**L07** — Brains are measured, not trusted. In the quiz, the brain locks in its prediction before
you answer, and then we reveal whether it was right.

**L08** — Every brain shows its accuracy against a simple baseline. Security reviewer gets
seventy-five percent against fifty-eight.

**L09** — And Support lead is no better than the baseline, so we flag it as weak, right on the
screen. We'd rather show that than hide it.

## Scene 5 · Ask the panel (1:50–2:50) · on screen: PRD byline → Ask the panel → cards → synthesis → post comment
**L10** — Now the real work. On the PRD in Confluence, click Ask the panel and choose your
stakeholders.

**L11** — Each brain reads the page and answers in its own voice, citing only beliefs it actually
holds. Here, the Security reviewer wants the vendor paperwork before any data leaves the company.

**L12** — The synthesis shows where they agree, where they clash, a joint solution, and the
questions you should still ask the real people.

**L13** — One click posts it as a page comment, clearly labelled as a rehearsal.

## Scene 6 · Epic pre-mortem (2:50–3:30) · on screen: Jira epic → pre-mortem → risks → create issue → open it
**L14** — In Jira, the epic pre-mortem imagines the launch has already failed, and works backwards.

**L15** — Pick the risks that matter, and they become real Jira issues under the epic. Each one
lists the brains and the exact quotes behind it, so your team can check the reasoning, not just
the conclusion.

## Scene 7 · Rovo agent (3:30–4:05) · on screen: Rovo chat → BrainPrint Panel → list brains → start panel → confirm → result
**L16** — Everything also works in Rovo. The BrainPrint Panel agent lists the brains with their
real accuracy, starts a panel on the page you're viewing, and asks for confirmation before it
runs anything.

**L17** — It's built from Forge action modules and a reusable Rovo skill, so other agents can call
the same panel as a tool.

## Scene 8 · Under the hood (4:05–4:20) · on screen: architecture card
**L18** — It all runs on Atlassian Forge: Forge LLMs, a belief graph in Forge SQL, and an async
queue. No data leaves Atlassian.

## Scene 9 · Close (4:20–4:30) · on screen: logo card + rehearsal label
**L19** — BrainPrint Panel. Rehearse the review before the review.

**L20** — A rehearsal, not a substitute for asking the real people.

---
About 470 words in total, which is about 3 minutes 40 seconds of speech at a calm pace. The rest
of the 4:30 is on-screen action.
