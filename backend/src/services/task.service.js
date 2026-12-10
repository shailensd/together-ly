import { Task } from '../models/task.model.js';
import { Membership } from '../models/membership.model.js';
import { User } from '../models/user.model.js';

// Loads a squad's tasks in the shape the API and the MCP tool both use.
// A task whose owner has since left the squad shows as unassigned: that person
// can no longer see the squad, so their name should not be attached to its work.
export const loadTasks = async (squadId) => {
    const [tasks, memberships] = await Promise.all([
        Task.find({ squadId }).sort({ createdAt: 1 }),
        Membership.find({ squadId, status: 'active' }),
    ]);
    const activeIds = new Set(memberships.map((m) => m.userId));
    const users = await User.find({ clerkId: { $in: [...activeIds] } });
    const nameById = new Map(users.map((u) => [u.clerkId, u.name]));

    return tasks.map((t) => ({
        id: t._id,
        title: t.title,
        status: t.status,
        owner: t.ownerId && activeIds.has(t.ownerId) ? { id: t.ownerId, name: nameById.get(t.ownerId) ?? 'Unknown user' } : null,
        createdBy: t.createdBy,
        createdAt: t.createdAt,
        doneAt: t.doneAt ?? null,
    }));
};
