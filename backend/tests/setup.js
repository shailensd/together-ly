import { vi } from 'vitest';

// Calls go through Stream's video API; no test may reach it. Tests that care about calls
// import these mocks and set their behaviour.
vi.mock('../src/config/streamVideo.js', async () => {
    // Pure helpers (ids) stay real; everything that would call Stream is replaced.
    const actual = await vi.importActual('../src/config/streamVideo.js');
    return {
        ...actual,
        ensureSquadCall: vi.fn(async (squadId, userId, callId) => ({
            callType: 'squad',
            callId: callId ?? `squad-${squadId}`,
        })),
        ringSquadCall: vi.fn(async (squadId, callerId, memberIds, { audioOnly = false } = {}) => ({
            callType: 'squad',
            callId: `squad-${squadId}-0123456789`,
            audioOnly,
        })),
        removeCallMember: vi.fn(async () => {}),
        setupSquadCallType: vi.fn(async () => 'updated'),
    };
});
