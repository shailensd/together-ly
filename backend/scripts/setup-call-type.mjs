// Run once per Stream app (npm run calls:setup) BEFORE deploying member-only calls.
// Creates or updates the "squad" call type so that only call members can join.
// It reads the keys from backend/.env and never prints them.
import { setupSquadCallType } from '../src/config/streamVideo.js';

const result = await setupSquadCallType();
console.log(`call type "squad" ${result}`);
process.exit(0);
