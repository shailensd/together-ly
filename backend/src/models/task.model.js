import mongoose from 'mongoose';

export const TASK_STATUSES = ['todo', 'doing', 'done'];
export const MAX_TASK_TITLE = 140;
// Bounds on board size: how many can be unfinished at once, and how many exist in total.
export const MAX_OPEN_TASKS_PER_SQUAD = 50;
export const MAX_TASKS_PER_SQUAD = 200;

const taskSchema = new mongoose.Schema(
    {
        squadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Squad', required: true },
        title: { type: String, required: true, maxlength: MAX_TASK_TITLE },
        // Clerk id of the member doing the task. Optional: an unassigned task is fine.
        ownerId: { type: String },
        status: { type: String, enum: TASK_STATUSES, default: 'todo' },
        createdBy: { type: String, required: true },
        // Set when the task moves to done, cleared if it is reopened.
        doneAt: { type: Date },
    },
    { timestamps: true }
);

taskSchema.index({ squadId: 1, createdAt: 1 });

export const Task = mongoose.model('Task', taskSchema);
