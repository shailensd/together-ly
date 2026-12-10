import { Task, MAX_OPEN_TASKS_PER_SQUAD, MAX_TASKS_PER_SQUAD } from '../models/task.model.js';
import { Membership } from '../models/membership.model.js';
import { findSecrets } from '../utils/secrets.js';
import { loadTasks } from '../services/task.service.js';

// Same rule as context and summaries: a closed squad is read-only.
const squadIsWritable = (squad) => ['open', 'active'].includes(squad.status);
const CLOSED_MESSAGE = 'This squad is closed, so its tasks can no longer change';

const isActiveMember = (squadId, userId) => Membership.exists({ squadId, userId, status: 'active' });

const secretError = (title) => {
    const secrets = findSecrets(title);
    return secrets.length > 0 ? `This title looks like it contains a secret (${secrets.join(', ')}). It was not saved.` : null;
};

const openCount = (squadId) => Task.countDocuments({ squadId, status: { $ne: 'done' } });

// The squadId in the filter is what stops someone reaching another squad's tasks by id.
const loadTask = (req) => Task.findOne({ _id: req.params.taskId, squadId: req.squad._id });

const respondWith = async (res, status, squadId, taskId) => {
    const tasks = await loadTasks(squadId);
    res.status(status).json({ task: tasks.find((t) => String(t.id) === String(taskId)), tasks });
};

export const listTasks = async (req, res) => {
    res.json({ tasks: await loadTasks(req.squad._id) });
};

export const createTask = async (req, res) => {
    const { squad } = req;
    const { title, ownerId } = req.body;

    if (!squadIsWritable(squad)) return res.status(409).json({ error: CLOSED_MESSAGE });
    const secret = secretError(title);
    if (secret) return res.status(422).json({ error: secret });
    if (ownerId && !(await isActiveMember(squad._id, ownerId))) {
        return res.status(422).json({ error: 'The owner must be a member of this squad' });
    }
    if ((await openCount(squad._id)) >= MAX_OPEN_TASKS_PER_SQUAD) {
        return res.status(409).json({ error: `This squad already has ${MAX_OPEN_TASKS_PER_SQUAD} unfinished tasks. Finish or delete some first.` });
    }
    if ((await Task.countDocuments({ squadId: squad._id })) >= MAX_TASKS_PER_SQUAD) {
        return res.status(409).json({ error: `This squad has reached ${MAX_TASKS_PER_SQUAD} tasks. Delete finished ones first.` });
    }

    const task = await Task.create({ squadId: squad._id, title, ownerId, createdBy: req.membership.userId });
    await respondWith(res, 201, squad._id, task._id);
};

export const updateTask = async (req, res) => {
    const { squad } = req;
    const { title, status, ownerId } = req.body;

    if (!squadIsWritable(squad)) return res.status(409).json({ error: CLOSED_MESSAGE });
    const task = await loadTask(req);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (title !== undefined) {
        const secret = secretError(title);
        if (secret) return res.status(422).json({ error: secret });
        task.title = title;
    }
    if (ownerId !== undefined) {
        if (ownerId !== null && !(await isActiveMember(squad._id, ownerId))) {
            return res.status(422).json({ error: 'The owner must be a member of this squad' });
        }
        task.ownerId = ownerId ?? undefined;
    }
    if (status !== undefined && status !== task.status) {
        // Reopening a finished task must respect the same cap as creating one.
        if (task.status === 'done' && (await openCount(squad._id)) >= MAX_OPEN_TASKS_PER_SQUAD) {
            return res.status(409).json({ error: `This squad already has ${MAX_OPEN_TASKS_PER_SQUAD} unfinished tasks.` });
        }
        task.status = status;
        task.doneAt = status === 'done' ? new Date() : undefined;
    }

    await task.save();
    await respondWith(res, 200, squad._id, task._id);
};

// Only whoever created the task, or the squad owner, may delete it. Moving and
// editing are open to every member; deleting is the one action that loses work.
export const deleteTask = async (req, res) => {
    const { squad, membership } = req;

    if (!squadIsWritable(squad)) return res.status(409).json({ error: CLOSED_MESSAGE });
    const task = await loadTask(req);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (task.createdBy !== membership.userId && membership.role !== 'owner') {
        return res.status(403).json({ error: 'Only the person who created this task or the squad owner can delete it' });
    }

    await task.deleteOne();
    res.json({ tasks: await loadTasks(squad._id) });
};
