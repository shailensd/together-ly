// Detects common secret formats so they are not copied into shared context
// (which is later handed to every teammate's AI tools).
// This is a best-effort safety net, not a guarantee: it catches well-known
// formats, not every possible secret.
const PATTERNS = [
    { name: 'AWS access key', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
    { name: 'private key', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
    { name: 'GitHub token', regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
    { name: 'Slack token', regex: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
    { name: 'Stripe live key', regex: /\b[rs]k_live_[A-Za-z0-9]{16,}\b/g },
    { name: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
    { name: 'Anthropic or OpenAI key', regex: /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}\b/g },
    { name: 'JSON web token', regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
    {
        name: 'credential assignment',
        regex: /\b(?:api[_-]?key|secret|token|password|passwd)\b\s*[:=]\s*["']?[A-Za-z0-9/+_.-]{12,}/gi,
    },
];

// Returns the NAMES of the secret types found (never the secret itself),
// so the response can explain the problem without echoing the secret back.
export const findSecrets = (text) => {
    const found = [];
    for (const { name, regex } of PATTERNS) {
        regex.lastIndex = 0; // global regexes keep state between calls
        if (regex.test(text)) found.push(name);
    }
    return found;
};

export const redactSecrets = (text) => {
    let result = text;
    for (const { regex } of PATTERNS) result = result.replace(regex, '[REDACTED]');
    return result;
};
