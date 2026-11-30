/**
 * Puts the mock's sample events on a running ticketmesh, so the e2e suite checks the same
 * events against the real stack (E2E_GATEWAY=real). Idempotent: an existing slug is left as it
 * is. Logs in as ticketmesh's dev organizer (docker-compose AUTH_DEV_SEED_ORGANIZER).
 *
 *   npm run seed:sample            (ticketmesh: make up)
 */
import { largeEventData, mixedEventData } from '../src/mocks/sample-events.ts';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const ORGANIZER = {
	email: process.env.ORGANIZER_EMAIL ?? 'organizer@ticketmesh.test',
	password: process.env.ORGANIZER_PASSWORD ?? 'local-organizer-pass'
};

async function call(path: string, init: RequestInit = {}) {
	// Content-Type only with a body: Fastify rejects an empty JSON body (the publish call).
	const res = await fetch(`${GATEWAY}${path}`, {
		...init,
		headers: {
			...(init.body ? { 'content-type': 'application/json' } : {}),
			...(init.headers ?? {})
		}
	});
	const body = res.status === 204 ? null : await res.json().catch(() => null);
	return { status: res.status, body };
}

const login = await call('/v1/auth/token', { method: 'POST', body: JSON.stringify(ORGANIZER) });
if (login.status !== 200)
	throw new Error(`organizer login failed: ${login.status} ${JSON.stringify(login.body)}`);
const auth = { authorization: `Bearer ${login.body.access_token}` };

for (const sample of [mixedEventData, largeEventData]) {
	const { slug, name, venue, startsAt, currency, seatMap, limits } = sample;
	const existing = await call(`/v1/events/slug/${slug}`);
	let id: string;
	if (existing.status === 200) {
		id = existing.body.id;
		console.log(`${slug}: exists (${existing.body.status})`);
	} else {
		const created = await call('/v1/events', {
			method: 'POST',
			headers: auth,
			body: JSON.stringify({ slug, name, venue, startsAt, currency, seatMap, limits })
		});
		if (created.status !== 201)
			throw new Error(`${slug}: create ${created.status} ${JSON.stringify(created.body)}`);
		id = created.body.id;
		console.log(`${slug}: created`);
	}
	const current = await call(`/v1/events/${id}`);
	if (current.body.status === 'draft') {
		const published = await call(`/v1/events/${id}/publish`, { method: 'POST', headers: auth });
		if (published.status !== 200)
			throw new Error(`${slug}: publish ${published.status} ${JSON.stringify(published.body)}`);
		console.log(`${slug}: published`);
	}
	// Inventory materialises the seats from the published event, asynchronously.
	for (let i = 0; ; i++) {
		const availability = await call(`/v1/inventory/events/${id}/availability`);
		if (availability.status === 200) {
			const seats = Object.keys(availability.body.seats).length;
			const zones = Object.keys(availability.body.zones).length;
			console.log(`${slug}: inventory ready, ${seats} seats, ${zones} standing zones`);
			break;
		}
		if (i === 30)
			throw new Error(`${slug}: inventory not ready after 15 s (${availability.status})`);
		await new Promise((r) => setTimeout(r, 500));
	}
}
