import { describe, it, expect, vi, beforeEach } from 'vitest';

// The other tests replace this module with a stub (tests/setup.js). This one tests the real code
// against a fake Stream client, to check exactly what we ask Stream to do.
const calls = vi.hoisted(() => ({ getOrCreate: vi.fn(async () => ({})), updateCallMembers: vi.fn(async () => ({})), made: [] }));
vi.mock('@stream-io/node-sdk', () => ({
    StreamClient: class {
        video = {
            call: (type, id) => {
                calls.made.push([type, id]);
                return { getOrCreate: calls.getOrCreate, updateCallMembers: calls.updateCallMembers };
            },
        };
    },
}));

const { ensureSquadCall, removeCallMember } = await vi.importActual('../src/config/streamVideo.js');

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

    it('removes a member from the room by id', async () => {
        await removeCallMember('abc123', 'user_1');
        expect(calls.updateCallMembers).toHaveBeenCalledWith({ remove_members: ['user_1'] });
    });
});
