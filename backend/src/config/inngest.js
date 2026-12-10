import { Inngest } from "inngest";
import { connectDB } from "./db.js";
import { User } from "../models/user.model.js";
import { closeExpiredSquads } from "../services/squadLifecycle.service.js";
import { sendDueReminders } from "../services/reminder.service.js";
import { upsertStreamUser, deleteStreamUser } from "./stream.js";

// Create a client to send and receive events
export const inngest = new Inngest({ id: "togetherly" });

const syncUser = inngest.createFunction(
    { id: "sync-user" },
    { event: "clerk/user.created" },
    async ({ event }) => {
        await connectDB();
        const { id, email_addresses, first_name, last_name, image_url } = event.data;

        const newUser = {
            clerkId: id,
            email: email_addresses[0].email_address,
            name: `${first_name || ""} ${last_name || ""}`,
            image: image_url,
        };
        await User.create(newUser);
        await upsertStreamUser({
            id: newUser.clerkId.toString(),
            name: newUser.name,
            image: newUser.image,
        });
    }
);

const deleteUserFromDB = inngest.createFunction(
    { id: "delete-user-from-db" },
    { event: "clerk/user.deleted" },
    async ({ event }) => {
        await connectDB();
        const { id } = event.data;
        await User.deleteOne({ clerkId: id });
        await deleteStreamUser(id.toString());
    }
);

// Every 15 minutes: close squads whose deadline has passed (so the chat freezes on time even if
// nobody opens them), then post the deadline reminder in any squad that is due one.
// Short squads (a few hours) need this granularity; the logic lives in the service so it is testable.
const deadlineReminders = inngest.createFunction(
    { id: "deadline-reminders" },
    { cron: "*/15 * * * *" },
    async () => {
        await connectDB();
        // Close first: a squad that just ended must not also get a reminder.
        const closed = await closeExpiredSquads();
        const reminders = await sendDueReminders();
        return { closed, reminders };
    }
);

export const functions = [syncUser, deleteUserFromDB, deadlineReminders];