/**
 * Puts the mock's sample events on a running ticketmesh, for browsing the real stack with the
 * same events as the mock. Idempotent: an existing slug is left as it is. Logs in as
 * ticketmesh's dev organizer (docker-compose AUTH_DEV_SEED_ORGANIZER). The e2e suite does not
 * need it: with E2E_GATEWAY=real it creates its own copy per run (tests/global-setup.ts).
 *
 *   npm run seed:sample            (ticketmesh: make up)
 */
import { largeEventData, mixedEventData } from '../src/mocks/sample-events.ts';
import { organizerAuth, putSampleEvent } from './sample-gateway.ts';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const ORGANIZER = {
	email: process.env.ORGANIZER_EMAIL ?? 'organizer@ticketmesh.test',
	password: process.env.ORGANIZER_PASSWORD ?? 'local-organizer-pass'
};

const auth = await organizerAuth(GATEWAY, ORGANIZER);
for (const sample of [mixedEventData, largeEventData]) await putSampleEvent(GATEWAY, auth, sample);
