import { Squad } from '../models/squad.model.js';
import { Membership } from '../models/membership.model.js';
import { closeIfExpired } from '../services/squadLifecycle.service.js';

// Loads the squad from :id and checks the caller is an ACTIVE member.
// Sets req.squad and req.membership for the handler.
//
// Non-members get 404, not 403. A 403 would confirm "this squad exists", which
// lets someone probe for squads they were never invited to. 404 reveals nothing.
export const requireSquadMember = async (req, res, next) => {
    try {
        const userId = req.auth().userId;
        const squad = await Squad.findById(req.params.id);
        const membership = squad
            ? await Membership.findOne({ squadId: squad._id, userId, status: 'active' })
            : null;

        if (!squad || !membership) {
            return res.status(404).json({ error: 'Squad not found' });
        }
        // Only members can trigger this: a stranger's request never gets this far.
        req.squad = await closeIfExpired(squad);
        req.membership = membership;
        next();
    } catch (error) {
        next(error);
    }
};

// Same as requireSquadMember, but the caller must also be the owner.
// Members who are not the owner get 403: they already know the squad exists,
// so there is nothing to hide, and a clear error is more helpful.
export const requireSquadOwner = async (req, res, next) => {
    await requireSquadMember(req, res, (err) => {
        if (err) return next(err);
        if (!req.membership) return; // response already sent
        if (req.membership.role !== 'owner') {
            return res.status(403).json({ error: 'Only the squad owner can do this' });
        }
        next();
    });
};
