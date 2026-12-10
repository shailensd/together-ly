import { describe, it, expect, vi, beforeEach } from 'vitest';

// The other tests replace this module with a stub (tests/setup.js). This one tests the real code
// against a fake Stream client, to check exactly what we ask Stream to do.
const calls = vi.hoisted(() => ({
    getOrCreate: vi.fn(async () => ({})),
    updateCallMembers: vi.fn(async () => ({})),
    queryCalls: vi.fn(async () => ({ calls: [] })),
    made: [],
}));
vi.mock('@stream-io/node-sdk', () => ({
    StreamClient: class {
        video = {
            queryCalls: calls.queryCalls,
            call: (type, id) => {
                calls.made.push([type, id]);
                return { getOrCreate: calls.getOrCreate, updateCallMembers: calls.updateCallMembers };
            },
        };
    },
}));

const { ensureSquadCall, ringSquadCall, removeCallMember, isSquadCallId } = await vi.importActual('../src/config/streamVideo.js');

beforeEach(() => {
    vi.clearAllMocks();
    calls.made.length = 0;
});

describe('squad call rooms', () => {
    it('registers the person with the call_member role, which is what the squad call type lets join', async () => {
        const result = await ensureSquadCall('abc123', 'user_1');
        expect(result).toEqual({ callType: 'squad', callId: 'squad-abc123' });
        expect(calls.made[0]).toEqual(['squad', 'squad-abc123']);
        expect(calls.getOrCreate.mock.calls[0][0].data.members).toEqual([{ user_id: 'user_1', role: 'call_member' }]);
        expect(calls.updateCallMembers).toHaveBeenCalledWith({
            update_members: [{ user_id: 'user_1', role: 'call_member' }],
        });
    });

    it('rings: a NEW room per call, created with ring on, every member registered, audio flag set', async () => {
        const result = await ringSquadCall('abc123', 'u1', ['u1', 'u2', 'u3'], { audioOnly: true });
        expect(result.callType).toBe('squad');
        expect(result.callId).toMatch(/^squad-abc123-[a-f0-9]{10}$/);
        expect(result.audioOnly).toBe(true);
        const body = calls.getOrCreate.mock.calls[0][0];
        expect(body.ring).toBe(true);
        expect(body.video).toBe(false);
        expect(body.data.created_by_id).toBe('u1');
        expect(body.data.custom).toEqual({ squadId: 'abc123', audioOnly: true });
        expect(body.data.members).toEqual([
            { user_id: 'u1', role: 'call_member' },
            { user_id: 'u2', role: 'call_member' },
            { user_id: 'u3', role: 'call_member' },
        ]);
        // two calls never share a room, because Stream does not ring an existing room
        const again = await ringSquadCall('abc123', 'u1', ['u1']);
        expect(again.callId).not.toBe(result.callId);
        expect(calls.getOrCreate.mock.calls[1][0].video).toBe(true);
    });

    it('recognises only this squad\'s room ids', () => {
        expect(isSquadCallId('abc123', 'squad-abc123')).toBe(true);
        expect(isSquadCallId('abc123', 'squad-abc123-0123456789')).toBe(true);
        expect(isSquadCallId('abc123', 'squad-zzz999-0123456789')).toBe(false);
        expect(isSquadCallId('abc123', 'squad-abc123-short')).toBe(false);
        expect(isSquadCallId('abc123', 'default')).toBe(false);
    });

    it('removes a member from the permanent room and every call room of the squad', async () => {
        calls.queryCalls.mockResolvedValueOnce({ calls: [{ call: { id: 'squad-abc123-0123456789' } }] });
        await removeCallMember('abc123', 'user_1');
        expect(calls.queryCalls.mock.calls[0][0].filter_conditions).toEqual({ 'custom.squadId': 'abc123' });
        const rooms = calls.made.map(([, id]) => id).sort();
        expect(rooms).toEqual(['squad-abc123', 'squad-abc123-0123456789']);
        expect(calls.updateCallMembers).toHaveBeenCalledTimes(2);
        for (const [arg] of calls.updateCallMembers.mock.calls) expect(arg).toEqual({ remove_members: ['user_1'] });
    });
});
