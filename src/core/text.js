// Pure text helpers. No Forge imports.

export const REHEARSAL_LABEL = 'Rehearsal, not a substitute for asking the real people.';

/** Lowercase, unify quotes/dashes/ellipses, collapse whitespace, trim. */
export function normalise(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when `quote` literally appears in `source` after normalisation. */
export function quoteAppearsIn(quote, source) {
  const q = normalise(quote).replace(/^["']+|["'.,;:!?]+$/g, '').trim();
  if (q.length < 3) return false;
  return normalise(source).includes(q);
}

const STOPWORDS = new Set(
  ('a an and are as at be been but by can could did do does for from had has have how i if in into is it its ' +
    'of on or our should so than that the their them then there these they this those to too was we were what ' +
    'when where which who why will with would you your not no yes all any more most less very just also about ' +
    'over under before after them us my me he she his her one two new make made use used using get got').split(' ')
);

/** Lowercase content words of length >= 3, de-duplicated, in order. */
export function keywords(text, max = 40) {
  const seen = new Set();
  const out = [];
  for (const raw of normalise(text).split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOPWORDS.has(raw)) continue;
    const w = stem(raw);
    if (seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= max) break;
  }
  return out;
}

/** Very small suffix stemmer so "budgets"/"budgeting" match "budget". */
export function stem(w) {
  return w.replace(/(ings|ing|ies|ied|es|ed|s)$/, (m) => (m === 'ies' || m === 'ied' ? 'y' : '')) || w;
}

/** Strip HTML/XML tags and entities from Confluence storage format into plain text. */
export function storageToText(storage) {
  return String(storage ?? '')
    .replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/g, ' ')
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/tr|\/div)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&[a-z]+;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/** Flatten Atlassian Document Format (Jira descriptions) into plain text. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  const inner = (node.content ?? []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem', 'codeBlock'].includes(node.type) ? inner + '\n' : inner;
}

export function truncate(text, max) {
  const s = String(text ?? '');
  return s.length <= max ? s : s.slice(0, max - 1) + '…';
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
