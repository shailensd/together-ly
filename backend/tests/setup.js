import { vi } from 'vitest';

// Calls go through Stream's video API; no test may reach it. Tests that care about calls
// import these mocks and set their behaviour.
vi.mock('../src/config/streamVideo.js', () => ({
    SQUAD_CALL_TYPE: 'squad',
    ensureSquadCall: vi.fn(async (squadId) => ({ callType: 'squad', callId: `squad-${squadId}` })),
    removeCallMember: vi.fn(async () => {}),
    setupSquadCallType: vi.fn(async () => 'updated'),
}));
