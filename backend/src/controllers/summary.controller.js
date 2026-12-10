import * as Sentry from '@sentry/node';
import { ENV } from '../config/env.js';
import { ContextSummary } from '../models/contextSummary.model.js';
import { User } from '../models/user.model.js';
import { findContextEntries } from '../services/context.service.js';
import { generateText, isLlmConfigured, LlmError } from '../services/llm.service.js';
import { buildPrompt, fingerprintEntries, loadSummaryView, parseModelOutput } from '../services/summary.service.js';

// Same rule as the rest of the context: a closed squad is read-only.
const squadIsWritable = (squad) => ['open', 'active'].includes(squad.status);
const CLOSED_MESSAGE = 'This squad is closed, so its summary can no longer change';

const DAY_MS = 24 * 60 * 60 * 1000;
// A generation that has been "in flight" longer than this crashed (a serverless function
// was killed, say). It is cleared so it cannot block the squad forever.
const STALE_GENERATING_MS = 3 * 60 * 1000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isBusy = (error) =>
    error.code === 'timeout' ||
    error.code === 'network' ||
    (error.code === 'provider' && (error.status === 429 || error.status >= 500));

// Free reasoning models can take 20+ seconds to think. One attempt gets 45s, so even a fast
// failure plus one retry stays inside the 60s function limit set in vercel.json.
const SUMMARY_TIMEOUT_MS = 45000;

// One retry, only for FAST failures that often clear up by themselves: a busy free model (429),
// a provider hiccup (5xx), a dropped connection. A timeout is not retried (a second 45s would
// blow the function limit), and neither are bad keys or empty credit.
const canRetry = (error) =>
    error.code === 'network' || (error.code === 'provider' && (error.status === 429 || error.status >= 500));

// Room for the reply. A summary is usually 2,500-3,500 tokens; at 4,000 one run was cut off
// mid-JSON and had to be thrown away. This is a ceiling, not a cost: the model stops when done.
const SUMMARY_MAX_TOKENS = 8000;

const askModel = async (prompt) => {
    const call = () =>
        generateText({ system: prompt.system, user: prompt.user, maxTokens: SUMMARY_MAX_TOKENS, temperature: 0.2, timeoutMs: SUMMARY_TIMEOUT_MS });
    try {
        return await call();
    } catch (error) {
        if (!(error instanceof LlmError) || !canRetry(error)) throw error;
        await pause(ENV.LLM_RETRY_DELAY_MS);
        return call();
    }
};

const sinceYesterday = () => new Date(Date.now() - DAY_MS);
const countToday = (squadId) =>
    ContextSummary.countDocuments({ squadId, createdAt: { $gte: sinceYesterday() }, status: { $ne: 'failed' } });

const nameOf = async (userId) => (userId ? (await User.findOne({ clerkId: userId }))?.name ?? 'Unknown user' : null);

const present = async (squadId, summary) => {
    const view = await loadSummaryView(squadId, summary);
    return { ...view, decidedByName: await nameOf(summary.decidedBy) };
};

export const generateSummary = async (req, res) => {
    const squad = req.squad;
    if (!squadIsWritable(squad)) return res.status(409).json({ error: CLOSED_MESSAGE });
    if (!isLlmConfigured()) return res.status(503).json({ error: 'AI summaries are not set up on this server' });

    const entries = await findContextEntries(squad._id, { limit: 500 });
    if (entries.length === 0) return res.status(422).json({ error: 'Add some context first: there is nothing to summarise' });

    // Nothing changed since the last summary: do not spend a model call to get the same answer.
    const fingerprint = fingerprintEntries(entries);
    const latest = await ContextSummary.findOne({ squadId: squad._id, status: { $in: ['proposed', 'accepted'] } }).sort({ createdAt: -1 });
    if (latest && latest.fingerprint === fingerprint) {
        return res.status(409).json({ error: 'The context has not changed since the last summary' });
    }

    if ((await countToday(squad._id)) >= ENV.SUMMARY_DAILY_LIMIT) {
        return res.status(429).json({ error: `This squad has used its ${ENV.SUMMARY_DAILY_LIMIT} summaries for today. Try again tomorrow.` });
    }

    await ContextSummary.updateMany(
        { squadId: squad._id, status: 'generating', createdAt: { $lt: new Date(Date.now() - STALE_GENERATING_MS) } },
        { status: 'failed', errorCode: 'abandoned' }
    );

    let summary;
    try {
        // The unique partial index on status "generating" makes this the lock.
        summary = await ContextSummary.create({
            squadId: squad._id,
            status: 'generating',
            requestedBy: req.auth().userId,
            fingerprint,
        });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ error: 'A summary is already being generated for this squad' });
        throw error;
    }

    const fail = async (code, status, message, error) => {
        summary.status = 'failed';
        summary.errorCode = code;
        await summary.save();
        // The prompt (the squad's private context) is never attached to the report.
        if (error && !['not_configured'].includes(code) && !(code === 'provider' && error.status === 429)) {
            Sentry.captureException(error, { tags: { component: 'summary', llmCode: code }, extra: { status: error.status } });
        }
        return res.status(status).json({ error: message });
    };

    const prompt = buildPrompt(squad, entries);

    let result;
    try {
        result = await askModel(prompt);
    } catch (error) {
        if (!(error instanceof LlmError)) return fail('unknown', 502, 'Could not generate a summary. Please try again.', error);
        if (error.code === 'not_configured') return fail('not_configured', 503, 'AI summaries are not set up on this server', error);
        if (isBusy(error)) return fail(error.code, 503, 'The AI model is busy right now. Try again in a minute.', error);
        return fail(error.code, 502, 'AI summaries are temporarily unavailable.', error);
    }

    let sections;
    try {
        sections = parseModelOutput(result.text, prompt.refToId, prompt.refToName);
    } catch (error) {
        return fail('bad_response', 502, 'The AI returned something unusable. Try again.', error);
    }

    // Only one proposal waits for a decision at a time; a newer one replaces it.
    await ContextSummary.updateMany({ squadId: squad._id, status: 'proposed' }, { status: 'replaced' });
    Object.assign(summary, {
        status: 'proposed',
        model: result.model,
        sections,
        entryCount: prompt.entryCount,
        truncated: prompt.truncated,
        usage: { promptTokens: result.usage?.prompt_tokens, completionTokens: result.usage?.completion_tokens },
    });
    await summary.save();

    res.status(201).json({ summary: await present(squad._id, summary) });
};

export const getSummary = async (req, res) => {
    const squadId = req.squad._id;
    const [accepted, proposed, generationsToday] = await Promise.all([
        ContextSummary.findOne({ squadId, status: 'accepted' }).sort({ createdAt: -1 }),
        ContextSummary.findOne({ squadId, status: 'proposed' }).sort({ createdAt: -1 }),
        countToday(squadId),
    ]);

    res.json({
        configured: isLlmConfigured(),
        dailyLimit: ENV.SUMMARY_DAILY_LIMIT,
        generationsToday,
        accepted: accepted ? await present(squadId, accepted) : null,
        proposed: proposed ? await present(squadId, proposed) : null,
    });
};

// Any active member may accept or reject, matching "entries go live immediately": the team
// is trusted. Who decided and when is recorded on the summary.
const decide = (decision) => async (req, res) => {
    const squad = req.squad;
    if (!squadIsWritable(squad)) return res.status(409).json({ error: CLOSED_MESSAGE });

    // One atomic update: of two simultaneous clicks, only one finds it still "proposed".
    const summary = await ContextSummary.findOneAndUpdate(
        { _id: req.params.summaryId, squadId: squad._id, status: 'proposed' },
        { status: decision, decidedBy: req.auth().userId, decidedAt: new Date() },
        { new: true }
    );
    if (!summary) return res.status(404).json({ error: 'Summary not found, or it was already decided' });

    if (decision === 'accepted') {
        await ContextSummary.updateMany({ squadId: squad._id, status: 'accepted', _id: { $ne: summary._id } }, { status: 'replaced' });
    }
    res.json({ summary: await present(squad._id, summary) });
};

export const acceptSummary = decide('accepted');
export const rejectSummary = decide('rejected');
