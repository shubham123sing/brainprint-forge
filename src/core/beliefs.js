// Belief extraction prompt + validation. No Forge imports.
import { quoteAppearsIn, truncate } from './text.js';

export const STANCES = ['agree', 'neutral', 'disagree'];
export const MAX_BELIEFS_PER_MESSAGE = 6;
export const MAX_MESSAGE_CHARS = 4000;

export function buildExtractMessages(messageText, brain) {
  const system = [
    'You extract beliefs from a message written by someone speaking AS a stakeholder role.',
    'Return JSON only: {"beliefs":[{"statement":string,"topic":string,"stance":"agree"|"neutral"|"disagree","strength":1|2|3,"quote":string}],',
    '"style":{"tone":string,"vocabulary":string,"sentence_length":string,"signature_phrases":[string]}}',
    'Rules:',
    `- At most ${MAX_BELIEFS_PER_MESSAGE} beliefs. Only beliefs the message actually expresses.`,
    '- "statement" is phrased POSITIVELY about its topic (e.g. "Paid pilots are worth it"); the direction goes in "stance".',
    '- "topic" is one or two lowercase words (e.g. budget, security, support, customer, delivery, legal, people).',
    '- "strength": 3 = strongly held, 2 = clear, 1 = tentative.',
    '- "quote" MUST be copied character-for-character from the message (a contiguous span, 5-30 words). Never paraphrase.',
    '- "style" describes how the speaker writes (merge with the previous style if given).',
  ].join('\n');
  const user = [
    `Brain: ${brain.name}${brain.description ? ` — ${brain.description}` : ''}`,
    brain.style ? `Previous style: ${JSON.stringify(brain.style)}` : '',
    'Message:',
    '"""',
    truncate(messageText, MAX_MESSAGE_CHARS),
    '"""',
  ]
    .filter(Boolean)
    .join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function clampStrength(n) {
  const v = Math.round(Number(n));
  return v >= 1 && v <= 3 ? v : 2;
}

/**
 * Keep only well-formed beliefs whose quote literally appears in the message.
 * Returns { kept, dropped, style }. `dropped` counts beliefs rejected for a missing quote.
 */
export function validateExtraction(raw, messageText) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.beliefs) ? raw.beliefs : [];
  const kept = [];
  let dropped = 0;
  for (const b of list.slice(0, MAX_BELIEFS_PER_MESSAGE * 2)) {
    if (!b || typeof b.statement !== 'string' || !b.statement.trim()) continue;
    const stance = String(b.stance ?? '').toLowerCase();
    if (!STANCES.includes(stance)) continue;
    if (typeof b.quote !== 'string' || !quoteAppearsIn(b.quote, messageText)) {
      dropped++;
      continue;
    }
    kept.push({
      statement: truncate(b.statement.trim(), 300),
      topic: truncate(String(b.topic ?? 'general').toLowerCase().trim() || 'general', 40),
      stance,
      strength: clampStrength(b.strength),
      quote: truncate(b.quote.trim(), 600),
    });
    if (kept.length >= MAX_BELIEFS_PER_MESSAGE) break;
  }
  const style = raw && typeof raw.style === 'object' && !Array.isArray(raw.style) ? sanitiseStyle(raw.style) : undefined;
  return { kept, dropped, style };
}

export function sanitiseStyle(style) {
  return {
    tone: truncate(String(style.tone ?? ''), 120),
    vocabulary: truncate(String(style.vocabulary ?? ''), 200),
    sentence_length: truncate(String(style.sentence_length ?? ''), 40),
    signature_phrases: (Array.isArray(style.signature_phrases) ? style.signature_phrases : [])
      .slice(0, 5)
      .map((p) => truncate(String(p), 80)),
  };
}

/** Belief created from a quiz answer: the quote is the whole stored answer message, so it always verifies. */
export function quizAnswerMessage(statement, stance, reason) {
  const r = String(reason ?? '').trim();
  return r ? truncate(r, 600) : `Answered "${stance}" to: ${statement}`;
}
