import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ENV } from '../src/config/env.js';
import { generateText, isLlmConfigured, LlmError } from '../src/services/llm.service.js';

const KEY = 'sk-or-test-key-123';
const okResponse = (body, init = {}) => ({ ok: true, status: 200, json: async () => body, ...init });
const completion = (text = 'hello') => ({ model: 'anthropic/claude-haiku-5.5', choices: [{ message: { content: text } }], usage: { prompt_tokens: 5, completion_tokens: 2 } });

describe('llm service (OpenRouter)', () => {
    let fetchMock;
    const saved = { ...ENV };

    beforeEach(() => {
        ENV.OPENROUTER_API_KEY = KEY;
        ENV.OPENROUTER_MODEL = 'anthropic/claude-haiku-5.5';
        ENV.LLM_TIMEOUT_MS = 30000;
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        Object.assign(ENV, saved);
    });

    it('sends the key, model and messages to OpenRouter and returns the text and usage', async () => {
        fetchMock.mockResolvedValue(okResponse(completion('structured output')));

        const result = await generateText({ system: 'be brief', user: 'summarise this', maxTokens: 200 });

        expect(result).toEqual({ text: 'structured output', model: 'anthropic/claude-haiku-5.5', usage: { prompt_tokens: 5, completion_tokens: 2 } });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
        expect(init.method).toBe('POST');
        expect(init.headers.Authorization).toBe(`Bearer ${KEY}`);
        const body = JSON.parse(init.body);
        expect(body.model).toBe('anthropic/claude-haiku-5.5');
        expect(body.max_tokens).toBe(200);
        expect(body.messages).toEqual([
            { role: 'system', content: 'be brief' },
            { role: 'user', content: 'summarise this' },
        ]);
    });

    it('uses the configured model unless one is passed in', async () => {
        ENV.OPENROUTER_MODEL = 'anthropic/claude-sonnet-5.5';
        fetchMock.mockResolvedValue(okResponse(completion()));
        await generateText({ user: 'x' });
        expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe('anthropic/claude-sonnet-5.5');
        await generateText({ user: 'x', model: 'anthropic/claude-haiku-5.5' });
        expect(JSON.parse(fetchMock.mock.calls[1][1].body).model).toBe('anthropic/claude-haiku-5.5');
    });

    it('reports not configured without making any request when there is no key', async () => {
        ENV.OPENROUTER_API_KEY = undefined;
        expect(isLlmConfigured()).toBe(false);
        await expect(generateText({ user: 'x' })).rejects.toMatchObject({ name: 'LlmError', code: 'not_configured' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('turns a provider error into an LlmError with the status, without leaking the key or the body', async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 402, json: async () => ({ error: { message: `no credit for ${KEY}` } }) });
        const error = await generateText({ user: 'secret team text' }).catch((e) => e);
        expect(error).toBeInstanceOf(LlmError);
        expect(error).toMatchObject({ code: 'provider', status: 402 });
        expect(error.message).not.toContain(KEY);
        expect(error.message).not.toContain('secret team text');
    });

    it('rejects an empty or malformed completion', async () => {
        fetchMock.mockResolvedValueOnce(okResponse({ choices: [] }));
        await expect(generateText({ user: 'x' })).rejects.toMatchObject({ code: 'bad_response' });
        fetchMock.mockResolvedValueOnce(okResponse(completion('   ')));
        await expect(generateText({ user: 'x' })).rejects.toMatchObject({ code: 'bad_response' });
        fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new Error('not json'); } });
        await expect(generateText({ user: 'x' })).rejects.toMatchObject({ code: 'bad_response' });
    });

    it('maps a network failure and a timeout to their own codes', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
        await expect(generateText({ user: 'x' })).rejects.toMatchObject({ code: 'network' });

        ENV.LLM_TIMEOUT_MS = 20;
        // A fetch that never answers but honours the abort signal, like the real one.
        fetchMock.mockImplementationOnce((_url, { signal }) => new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }));
        await expect(generateText({ user: 'x' })).rejects.toMatchObject({ code: 'timeout' });
    });
});
