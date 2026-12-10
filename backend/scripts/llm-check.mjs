// Verifies the OpenRouter key and model with one tiny request.
// Run from the backend folder:  npm run llm:check
// It prints whether the call worked and the token usage, never the key.
import { ENV } from '../src/config/env.js';
import { generateText, isLlmConfigured, LlmError } from '../src/services/llm.service.js';

if (!isLlmConfigured()) {
    console.error('OPENROUTER_API_KEY is not set. Add it to backend/.env (see README).');
    process.exit(1);
}

try {
    const { text, model, usage } = await generateText({
        user: 'Reply with the single word: ok',
        // Generous on purpose: reasoning models spend part of this on thinking before they answer.
        maxTokens: 300,
    });
    console.log(`OK  model=${model}  reply=${JSON.stringify(text.trim())}  usage=${JSON.stringify(usage)}`);
} catch (error) {
    if (error instanceof LlmError) {
        console.error(`FAILED (${error.code}${error.status ? ` ${error.status}` : ''}): ${error.message}`);
        if (error.status === 401) console.error('The key was rejected. Check it was copied completely.');
        if (error.status === 429) console.error('Rate limited. Free models have low request limits; wait a minute and retry.');
        if (error.status === 402) console.error('The OpenRouter account is out of credit.');
        if (error.status === 404 || error.status === 400) console.error(`Check OPENROUTER_MODEL (currently ${ENV.OPENROUTER_MODEL}).`);
    } else {
        console.error('FAILED:', error.message);
    }
    process.exit(1);
}
