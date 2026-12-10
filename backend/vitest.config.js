import { defineConfig } from 'vitest/config';

// The suite sends hundreds of requests from one address, far above the production
// rate limits. Raise them here; a dedicated test (app.test.js) proves the limiter still works.
export default defineConfig({
    test: {
        // Keeps every test file from reaching the real Stream video API.
        setupFiles: ['./tests/setup.js'],
        env: { API_RATE_LIMIT: '100000', MCP_RATE_LIMIT: '100000', LLM_RETRY_DELAY_MS: '0' },
    },
});
