// Render panel results as Confluence storage HTML, Jira ADF, and plain text. No Forge imports.
import { accuracyLine } from './accuracy.js';
import { REHEARSAL_LABEL, escapeHtml as h, truncate } from './text.js';

/** result = { panel:{question, synthesis}, responses:[{brain_name, reaction, says, concerns, would_do, citations:[{quote}], accuracy}] } */
export function panelToStorage(result) {
  const { panel, responses } = result;
  const s = panel.synthesis || {};
  const parts = [];
  parts.push(
    `<ac:structured-macro ac:name="info"><ac:rich-text-body><p><strong>BrainPrint Panel — ${h(REHEARSAL_LABEL)}</strong></p>` +
      `<p>Brains: ${h(responses.map((r) => r.brain_name).join(', '))}. Question: ${h(panel.question)}</p></ac:rich-text-body></ac:structured-macro>`
  );
  for (const r of responses) {
    parts.push(`<h3>${h(r.brain_name)} — ${h(r.reaction)}</h3>`);
    parts.push(`<p><em>Accuracy: ${h(accuracyLine(r.accuracy))}</em></p>`);
    parts.push(`<p>${h(r.says)}</p>`);
    if (r.concerns?.length) parts.push(`<ul>${r.concerns.map((c) => `<li>${h(c)}</li>`).join('')}</ul>`);
    if (r.would_do) parts.push(`<p><strong>Would do:</strong> ${h(r.would_do)}</p>`);
    if (r.citations?.length)
      parts.push(`<p><strong>Cited beliefs:</strong></p><ul>${r.citations.map((c) => `<li>&ldquo;${h(c.quote)}&rdquo;</li>`).join('')}</ul>`);
  }
  if (s.agreements?.length) parts.push(`<h3>Agreements</h3><ul>${s.agreements.map((a) => `<li>${h(a)}</li>`).join('')}</ul>`);
  if (s.conflicts?.length)
    parts.push(
      `<h3>Conflicts</h3><ul>${s.conflicts
        .map((c) => `<li><strong>${h(c.between.join(' vs '))}</strong> on ${h(c.about)}: ${h(c.positions)}</li>`)
        .join('')}</ul>`
    );
  if (s.joint_solution) parts.push(`<h3>Joint solution</h3><p>${h(s.joint_solution)}</p>`);
  if (s.questions_for_real_stakeholders?.length)
    parts.push(
      `<h3>Ask the real stakeholders</h3><ul>${s.questions_for_real_stakeholders.map((q) => `<li>${h(q)}</li>`).join('')}</ul>`
    );
  parts.push(`<p><em>${h(REHEARSAL_LABEL)}</em></p>`);
  return parts.join('');
}

// ---------- ADF helpers ----------
const text = (t, marks) => (marks ? { type: 'text', text: String(t), marks } : { type: 'text', text: String(t) });
const para = (...content) => ({ type: 'paragraph', content: content.filter((c) => c && c.text !== '') });
const heading = (t, level = 3) => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const bullets = (items) => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [para(typeof i === 'string' ? text(i) : i)] })),
});
const strong = (t) => text(t, [{ type: 'strong' }]);
const em = (t) => text(t, [{ type: 'em' }]);

export function panelToAdf(result) {
  const { panel, responses } = result;
  const s = panel.synthesis || {};
  const content = [
    {
      type: 'panel',
      attrs: { panelType: 'info' },
      content: [para(strong(`BrainPrint Panel — ${REHEARSAL_LABEL}`)), para(text(`Question: ${panel.question}`))],
    },
  ];
  for (const r of responses) {
    content.push(heading(`${r.brain_name} — ${r.reaction}`));
    content.push(para(em(`Accuracy: ${accuracyLine(r.accuracy)}`)));
    content.push(para(text(r.says)));
    if (r.concerns?.length) content.push(bullets(r.concerns));
    if (r.citations?.length) content.push(bullets(r.citations.map((c) => `“${c.quote}”`)));
  }
  if (s.agreements?.length) content.push(heading('Agreements'), bullets(s.agreements));
  if (s.conflicts?.length)
    content.push(heading('Conflicts'), bullets(s.conflicts.map((c) => `${c.between.join(' vs ')} on ${c.about}: ${c.positions}`)));
  if (s.joint_solution) content.push(heading('Joint solution'), para(text(s.joint_solution)));
  if (s.risks?.length) content.push(heading('Risks'), bullets(s.risks.map((r) => `${r.title} — ${r.why}`)));
  if (s.questions_for_real_stakeholders?.length)
    content.push(heading('Ask the real stakeholders'), bullets(s.questions_for_real_stakeholders));
  content.push(para(em(REHEARSAL_LABEL)));
  return { type: 'doc', version: 1, content };
}

/** Description of a Jira risk issue created from a pre-mortem risk. quotes: [{brain_name, quote}] */
export function riskToAdf(risk, quotes, epicKey, panelId) {
  const content = [
    para(text(risk.why || risk.title)),
    heading('Raised by (BrainPrint role-brains)', 4),
    bullets(risk.brains.length ? risk.brains : ['(panel synthesis)']),
  ];
  if (quotes.length) {
    content.push(heading('Evidence (verbatim stored quotes)', 4));
    content.push(bullets(quotes.map((q) => `${q.brain_name}: “${q.quote}”`)));
  }
  content.push(para(em(`From the BrainPrint pre-mortem of ${epicKey} (panel ${panelId}). ${REHEARSAL_LABEL}`)));
  return { type: 'doc', version: 1, content };
}

/** Compact plain-text/JSON-friendly view for Rovo. */
export function panelToRovo(result) {
  const { panel, responses } = result;
  return {
    panelId: panel.id,
    status: panel.status,
    question: panel.question,
    about: panel.context_title,
    brains: responses.map((r) => ({
      brain: r.brain_name,
      reaction: r.reaction,
      says: r.says,
      concerns: r.concerns,
      would_do: r.would_do,
      cited_quotes: r.citations.map((c) => c.quote),
      accuracy: accuracyLine(r.accuracy),
      weak: r.accuracy?.weak ?? true,
    })),
    synthesis: panel.synthesis,
    label: REHEARSAL_LABEL,
  };
}

export function shortList(items, n = 3) {
  return items.slice(0, n).map((x) => truncate(x, 120));
}
