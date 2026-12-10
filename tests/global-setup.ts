import { mixedEventData } from '../src/mocks/sample-events.js';
import { createBusinessAccount, organizerAuth, putSampleEvent } from '../scripts/sample-gateway.js';
import { ADMIN, ORGANIZER, REAL } from './accounts.js';

/**
 * Against ticketmesh (E2E_GATEWAY=real), creates and publishes a fresh copy of the mock's
 * `sample-band-live` under a slug of its own, so every run starts with every seat free and no
 * run needs `make down`, and a business of its own for the Studio tests. Workers inherit
 * process.env, so tests/sample-event.ts reads the slug and tests/accounts.ts the business.
 * Against the mock, nothing: the mock serves `sample-band-live` itself.
 */
export default async function globalSetup() {
	if (!REAL) return;
	const gateway = process.env.GATEWAY_URL ?? 'http://localhost:8080';
	const slug = `${mixedEventData.slug}-${Date.now().toString(36)}`;
	const auth = await organizerAuth(gateway, ORGANIZER);
	await putSampleEvent(gateway, auth, { ...mixedEventData, slug });
	process.env.E2E_EVENT_SLUG = slug;
	const business = await createBusinessAccount(gateway, ADMIN, `E2E business ${slug}`);
	process.env.E2E_BUSINESS_EMAIL = business.email;
	process.env.E2E_BUSINESS_PASSWORD = business.password;
}
