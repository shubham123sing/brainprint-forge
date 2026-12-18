// Thin wrapper over Forge LLMs with 429 backoff. Returns assistant text.
import { chat } from '@forge/llm';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function contentToText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p) => (typeof p === 'string' ? p : p?.text ?? '')).join('');
  return '';
}

function isRateLimit(e) {
  return e?.status === 429 || /429|rate.?limit|too many/i.test(String(e?.message ?? ''));
}

export class LlmUnavailableError extends Error {}

export function makeCompleter({ model, maxTokens = 1200, usage }) {
  return async function complete(messages) {
    let delay = 2000;
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await chat({ model, messages, max_completion_tokens: maxTokens });
        if (usage && res.usage) {
          usage.calls = (usage.calls ?? 0) + 1;
          usage.input_tokens = (usage.input_tokens ?? 0) + (res.usage.input_tokens ?? 0);
          usage.output_tokens = (usage.output_tokens ?? 0) + (res.usage.output_tokens ?? 0);
        }
        if (res.choices?.[0]?.finish_reason === 'length') console.warn(`LLM output hit max_completion_tokens=${maxTokens} (${model})`);
        return contentToText(res.choices?.[0]?.message?.content);
      } catch (e) {
        // Hourly Forge LLMs usage quota (changelog 17 Dec 2026): retrying within the hour won't help.
        if (/FORGE_LLMS_USAGE_QUOTA_EXCEEDED|usage quota/i.test(`${e?.code ?? ''} ${e?.message ?? ''}`)) {
          throw new LlmUnavailableError(
            'The hourly AI usage quota for this app has been reached. Please try again after the start of the next hour (UTC).'
          );
        }
        if (isRateLimit(e) && attempt < 4) {
          await sleep(delay);
          delay *= 2;
          continue;
        }
        if (e?.status === 403 || /not enabled|forbidden|not available/i.test(String(e?.message ?? ''))) {
          throw new LlmUnavailableError(
            'Forge LLMs are not available for this installation. An admin must approve the app\'s AI (llm) permission.'
          );
        }
        throw e;
      }
    }
  };
}
