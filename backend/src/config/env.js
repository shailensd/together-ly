import 'dotenv/config';

export const ENV = {
    PORT: process.env.PORT || 5001,
    MONGODB_URI: process.env.MONGODB_URI,
    NODE_ENV: process.env.NODE_ENV,
    CLERK_PUBLISHABLE_KEY: process.env.CLERK_PUBLISHABLE_KEY,
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
    STREAM_API_KEY: process.env.STREAM_API_KEY,
    STREAM_API_SECRET: process.env.STREAM_API_SECRET,
    SENTRY_DSN: process.env.SENTRY_DSN,
    INNGEST_EVENT_KEY: process.env.INNGEST_EVENT_KEY,
    INNGEST_SIGNING_KEY: process.env.INNGEST_SIGNING_KEY,
    CLIENT_URL: process.env.CLIENT_URL,
    // LLM access via OpenRouter (used for context structuring). The key is optional: without it
    // the rest of the app works and LLM features report "not configured".
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL || 'google/gemma-4-31b-it:free',
    LLM_TIMEOUT_MS: Number(process.env.LLM_TIMEOUT_MS) || 25000,
    // Structuring limits: generations per squad per 24h, how much context goes into one prompt,
    // and the pause before the single retry when the model is busy.
    SUMMARY_DAILY_LIMIT: Number(process.env.SUMMARY_DAILY_LIMIT) || 10,
    SUMMARY_MAX_INPUT_CHARS: Number(process.env.SUMMARY_MAX_INPUT_CHARS) || 30000,
    LLM_RETRY_DELAY_MS: process.env.LLM_RETRY_DELAY_MS === undefined ? 2000 : Number(process.env.LLM_RETRY_DELAY_MS),
    // Requests per minute per IP. Defaults are deliberately modest; tests raise them.
    API_RATE_LIMIT: Number(process.env.API_RATE_LIMIT) || 120,
    MCP_RATE_LIMIT: Number(process.env.MCP_RATE_LIMIT) || 60,
};