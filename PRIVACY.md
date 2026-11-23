# BrainPrint Panel — Privacy Policy

_Last updated: 24 November 2026_

BrainPrint Panel ("the app") is an Atlassian Forge app for Confluence, Jira and Rovo, built for
the Atlassian Codegeist 2026 hackathon.

## Where data lives
The app runs entirely on Atlassian's Forge platform ("Runs on Atlassian"). All data is stored in
Forge SQL and Forge storage inside your Atlassian site's Forge environment. All AI processing uses
Forge LLMs, which Atlassian hosts. The app has **no external backend and sends no data outside
Atlassian**. The developer cannot read your site's data.

## What the app stores
- **Brains and beliefs:** text that users type into the app while speaking as a stakeholder role,
  plus the beliefs extracted from it, each with its verbatim quote.
- **Quiz checks and panel results:** predictions, answers, and panel outputs.
- **Atlassian account IDs:** the creator of each brain, the owner of a "self" brain, and the user
  who ran each panel. These IDs are used to enforce permissions (for example, only the owner can
  edit a self brain) and to show users their own panel results. The app stores no names, emails or
  other profile data.
- **Page and issue excerpts:** when a user runs a panel, up to 12,000 characters of the page or
  epic text are stored with that panel result. The app reads pages and issues as the signed-in
  user, so it only sees content that user can already access.

## What the app writes to your site
The app writes only when a user clicks a button or asks the Rovo agent to do so:
- It posts panel results as page or issue comments.
- It creates Jira risk issues.

## Retention and deletion
Data stays in your site's Forge storage until you delete it. Users can delete beliefs and brains
in the Brain Library, and deleting a brain deletes all of its beliefs, messages and checks.
Uninstalling the app removes its Forge storage, as described in Atlassian's Forge data policies.

## AI disclaimer
Brains are role personas built from what people typed. Their outputs are a rehearsal, not a
substitute for asking the real people.

## Contact
Questions: see the support contact on the app's installation page.
