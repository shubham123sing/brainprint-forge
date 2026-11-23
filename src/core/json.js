// Defensive JSON handling for LLM output. No Forge imports.

/** Parse the first JSON object/array in `text`, tolerating code fences and prose. Returns undefined on failure. */
export function parseJsonLoose(text) {
  if (text == null) return undefined;
  if (typeof text === 'object') return text;
  let s = String(text).trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  try {
    return JSON.parse(s);
  } catch {
    /* fall through */
  }
  const start = s.search(/[[{]/);
  if (start < 0) return undefined;
  const open = s[start];
  const close = open === '{' ? '}' : ']';
  // Walk to the matching bracket, respecting strings.
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) {
      try {
        return JSON.parse(s.slice(start, i + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * Call an LLM for JSON. `complete(messages)` must resolve to the assistant text.
 * Retries once with a "valid JSON only" reminder. `validate(parsed)` may throw to reject.
 * Returns { value, attempts } or throws the last error.
 */
export async function callJson(complete, messages, validate = (v) => v) {
  let lastErr;
  let convo = messages;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const text = await complete(convo);
    const parsed = parseJsonLoose(text);
    if (parsed !== undefined) {
      try {
        return { value: validate(parsed), attempts: attempt };
      } catch (e) {
        lastErr = e;
      }
    } else {
      lastErr = new Error(`LLM did not return valid JSON (got ${String(text ?? '').length} chars: ${String(text ?? '').slice(0, 80)}…)`);
    }
    convo = [
      ...messages,
      { role: 'assistant', content: String(text ?? '').slice(0, 4000) },
      { role: 'user', content: 'Return valid JSON only, matching the requested schema. No prose, no code fences.' },
    ];
  }
  throw lastErr;
}
