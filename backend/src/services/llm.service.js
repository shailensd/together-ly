import { ENV } from '../config/env.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

// One error type for every way an LLM call can fail, so callers handle a single case and
// can turn it into a clean API response. `code` is stable; the message never contains
// the API key, request text, or the provider's raw response body.
export class LlmError extends Error {
    constructor(code, message, status) {
        super(message);
        this.name = 'LlmError';
        this.code = code; // not_configured | timeout | network | provider | bad_response
        this.status = status; // HTTP status from OpenRouter, when there was one
    }
}

export const isLlmConfigured = () => Boolean(ENV.OPENROUTER_API_KEY);

/**
 * Ask the model for text. OpenRouter speaks the OpenAI chat-completions format, so this is
 * a plain fetch: no SDK to install, audit, or keep up to date.
 *
 * Privacy: the prompt is a squad's shared context. It is sent to OpenRouter and the model
 * provider, and it is never logged here.
 */
export const generateText = async ({ system, user, maxTokens = 1500, temperature = 0.2, model, timeoutMs } = {}) => {
    if (!isLlmConfigured()) {
        throw new LlmError('not_configured', 'The LLM is not configured on this server');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs ?? ENV.LLM_TIMEOUT_MS);

    let response;
    try {
        response = await fetch(OPENROUTER_URL, {
            method: 'POST',
            signal: controller.signal,
            headers: {
                Authorization: `Bearer ${ENV.OPENROUTER_API_KEY}`,
                'Content-Type': 'application/json',
                // Optional headers OpenRouter uses to attribute usage to this app.
                'HTTP-Referer': ENV.CLIENT_URL || 'https://togetherly.app',
                'X-Title': 'Togetherly',
            },
            body: JSON.stringify({
                model: model || ENV.OPENROUTER_MODEL,
                max_tokens: maxTokens,
                temperature,
                messages: [
                    ...(system ? [{ role: 'system', content: system }] : []),
                    { role: 'user', content: user },
                ],
            }),
        });
    } catch (error) {
        if (error.name === 'AbortError') throw new LlmError('timeout', 'The LLM took too long to respond');
        throw new LlmError('network', 'Could not reach the LLM provider');
    } finally {
        clearTimeout(timer);
    }

    if (!response.ok) {
        // 401/403: bad key. 402: out of credit. 429: rate limited. Status is enough to act on.
        throw new LlmError('provider', `The LLM provider returned an error (${response.status})`, response.status);
    }

    let data;
    try {
        data = await response.json();
    } catch {
        throw new LlmError('bad_response', 'The LLM provider sent an unreadable response');
    }

    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || text.trim() === '') {
        throw new LlmError('bad_response', 'The LLM returned no text');
    }

    return { text, model: data.model ?? model ?? ENV.OPENROUTER_MODEL, usage: data.usage ?? null };
};
