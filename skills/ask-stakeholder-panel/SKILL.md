---
name: ask-stakeholder-panel
description: Rehearse how stakeholder role-brains (Finance approver, Security reviewer, Support lead, customers) will react to the Confluence page or Jira epic in context. Use when the user wants a pre-review rehearsal, a pre-mortem, or asks how stakeholders will react. Starts a panel run, waits for it, then reports each brain's reaction with its verbatim cited quotes and measured accuracy, plus agreements, conflicts and a joint solution.
allowed-tools: list-brains start-panel get-panel-result
---

# Ask the stakeholder panel

1. Call `list-brains` to see which brains exist and how accurate each one is. Prefer brains
   that are not flagged `weak`. Use at most 5.
2. Call `start-panel` with the user's question (default: "How will these stakeholders react to
   this proposal?") and, if the user named brains, a comma-separated `brainNames`.
3. Tell the user the panel is running (30-90 seconds). Do not invent results.
4. Call `get-panel-result` with the `panelId`. If `status` is not `done`, say it is still
   running and offer to check again.
5. Report one line per brain: reaction, one sentence in its voice, and at least one cited quote
   in quotation marks, plus its accuracy vs baseline ("unproven" if weak).
6. Then agreements, conflicts (who vs who, about what), the joint solution, and the questions to
   ask the real stakeholders.
7. End with: "Rehearsal, not a substitute for asking the real people."
