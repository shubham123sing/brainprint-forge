// Single place for model ids and app-wide limits.
export const MODELS = {
  brain: 'claude-haiku-5-5', // per-brain panel answers, extraction, predictions
  synthesis: 'claude-sonnet-5-5', // one synthesis call per panel
};
// Both default models reject temperature/top_p (see docs/VERIFIED.md), so neither is ever sent.
export const ALLOWED_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-5'];

export const QUEUE_KEY = 'brainprint-jobs';
export const SCHEMA_VERSION = 1;
export const MAX_BRAINS_PER_PANEL = 5; // => at most 6 LLM calls per panel run
export const EVIDENCE_K = 12;
export const MAX_BELIEFS_LOADED = 500;
export const REVIEW_DAYS = 90;

export const DEFAULT_SETTINGS = {
  brainModel: MODELS.brain,
  synthesisModel: MODELS.synthesis,
  maxBrains: MAX_BRAINS_PER_PANEL,
  allowSelf: true,
};
