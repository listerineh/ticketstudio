/**
 * Puts a sample event on a running ticketmesh through its gateway: log in as a business member,
 * create the event (an existing slug is left as it is), publish it, wait for inventory to
 * materialise its seats. Used by `npm run seed:sample` and by the e2e global setup
 * (tests/global-setup.ts), which creates a fresh copy per E2E_GATEWAY=real run.
 */
type SampleEvent = {
	slug: string;
	name: string;
	venue: unknown;
	startsAt: string;
	currency: string;
	seatMap: unknown;
	limits?: unknown;
};
type Auth = { authorization: string };

export function gatewayClient(gateway: string) {
	return async function call(path: string, init: RequestInit = {}) {
		// Content-Type only with a body: Fastify rejects an empty JSON body (the publish call).
		const res = await fetch(`${gateway}${path}`, {
			...init,
			headers: {
				...(init.body ? { 'content-type': 'application/json' } : {}),
				...(init.headers ?? {})
			}
		});
		const body = res.status === 204 ? null : await res.json().catch(() => null);
		return { status: res.status, body };
	};
}

/** Logs an account in (the organizer, a business member, the admin) and returns its header. */
export async function organizerAuth(
	gateway: string,
	account: { email: string; password: string }
): Promise<Auth> {
	const call = gatewayClient(gateway);
	const login = await call('/v1/auth/token', { method: 'POST', body: JSON.stringify(account) });
	if (login.status !== 200)
		throw new Error(
			`login as ${account.email} failed: ${login.status} ${JSON.stringify(login.body)}`
		);
	return { authorization: `Bearer ${login.body.access_token}` };
}

/** Creates (unless the slug exists) and publishes `sample`, then waits for its inventory. */
export async function putSampleEvent(
	gateway: string,
	auth: Auth,
	sample: SampleEvent,
	log: (line: string) => void = console.log
): Promise<string> {
	const call = gatewayClient(gateway);
	const { slug, name, venue, startsAt, currency, seatMap, limits } = sample;
	// Public reads show published events only (C1, since ticketmesh F3 b2): a slug found here is
	// already on sale; a draft is not found, so it is created (or refused as taken) below.
	const existing = await call(`/v1/events/slug/${slug}`);
	let id: string;
	if (existing.status === 200) {
		id = existing.body.id;
		log(`${slug}: exists (${existing.body.status})`);
	} else {
		const created = await call('/v1/events', {
			method: 'POST',
			headers: auth,
			body: JSON.stringify({ slug, name, venue, startsAt, currency, seatMap, limits })
		});
		if (created.status === 409)
			throw new Error(
				`${slug}: a draft with this slug exists and is not public; publish it from its business or pick another slug`
			);
		if (created.status !== 201)
			throw new Error(`${slug}: create ${created.status} ${JSON.stringify(created.body)}`);
		id = created.body.id;
		log(`${slug}: created`);
		const published = await call(`/v1/events/${id}/publish`, { method: 'POST', headers: auth });
		if (published.status !== 200)
			throw new Error(`${slug}: publish ${published.status} ${JSON.stringify(published.body)}`);
		log(`${slug}: published`);
	}
	// Inventory materialises the seats from the published event, asynchronously.
	for (let i = 0; ; i++) {
		const availability = await call(`/v1/inventory/events/${id}/availability`);
		if (availability.status === 200) {
			const seats = Object.keys(availability.body.seats).length;
			const zones = Object.keys(availability.body.zones).length;
			log(`${slug}: inventory ready, ${seats} seats, ${zones} standing zones`);
			return id;
		}
		if (i === 30)
			throw new Error(`${slug}: inventory not ready after 15 s (${availability.status})`);
		await new Promise((r) => setTimeout(r, 500));
	}
}

export type Account = { email: string; password: string };

/**
 * Creates a business and its first member through the admin endpoint (C8), logged in as
 * `admin`. Returns the member's credentials; the email is unique per call unless one is given.
 */
export async function createBusinessAccount(
	gateway: string,
	admin: Account,
	name: string,
	member: Account = {
		email: `business-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}@ticketmesh.test`,
		password: 'a-long-business-password'
	}
): Promise<Account & { businessId: string }> {
	const call = gatewayClient(gateway);
	const { authorization } = await organizerAuth(gateway, admin);
	const created = await call('/v1/admin/businesses', {
		method: 'POST',
		headers: { authorization },
		body: JSON.stringify({ name, member })
	});
	if (created.status !== 201)
		throw new Error(`create business: ${created.status} ${JSON.stringify(created.body)}`);
	return { ...member, businessId: created.body.id };
}
