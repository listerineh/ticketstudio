import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../mocks/handlers.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../mocks/node.js';
import { cancelEvent, resetCatalog } from '../../../../mocks/catalog.js';
import { mixedEvent } from '../../../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');
const gateway = createGateway({
	baseUrl: GATEWAY,
	fetch: (input, init) => globalThis.fetch(input, init),
	strict: true
});

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetCatalog();
});
afterAll(() => mockGateway.close());

const member = (business: string) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

const resume = async (token: string, id: string) => {
	try {
		return await load({
			params: { id },
			locals: { session: { token, roles: ['business'] } },
			fetch: globalThis.fetch,
			cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
			url: new URL(`http://studio.test/studio/events/${id}`),
			parent: vi.fn(async () => ({})),
			setHeaders: vi.fn()
		} as never);
	} catch (e) {
		if (isRedirect(e)) return { redirect: e.location };
		if (isHttpError(e)) return { error: e.status };
		throw e;
	}
};

describe('resuming a draft (T5, d4)', () => {
	it('opens at the first unfinished step, from what was saved', async () => {
		const created = await gateway.createDraft(member(BUSINESS_ID), {
			name: 'Noche de cumbia',
			startsAt: '2027-03-07T01:30:00.000Z'
		});
		if (!created.ok) throw new Error(created.error.code);
		const id = created.value.id;
		expect(await resume(member(BUSINESS_ID), id)).toEqual({
			redirect: `/studio/events/${id}/edit/layout`
		});
		const limited = await gateway.patchDraft(member(BUSINESS_ID), id, {
			version: created.value.version,
			venue: { name: 'Casa de la Música', city: 'Quito' },
			seatMap: { blocks: [{ id: 'pista', kind: 'standing', name: 'Pista', capacity: 80 }] }
		});
		if (!limited.ok) throw new Error(limited.error.code);
		expect(await resume(member(BUSINESS_ID), id)).toEqual({
			redirect: `/studio/events/${id}/edit/prices`
		});
	});

	it('another business, or no such draft, is the designed 404', async () => {
		const created = await gateway.createDraft(member(BUSINESS_ID), {
			name: 'Mine',
			startsAt: '2027-03-07T01:30:00.000Z'
		});
		if (!created.ok) throw new Error(created.error.code);
		expect(await resume(member(QUIET_BUSINESS_ID), created.value.id)).toEqual({ error: 404 });
		expect(await resume(member(BUSINESS_ID), 'nope')).toEqual({ error: 404 });
	});
});

describe('a published event’s page in the Studio (T7, F3 slice e)', () => {
	/** A draft with everything publishing asks for, published; returns it as the business reads it. */
	async function published() {
		const created = await gateway.createDraft(member(BUSINESS_ID), {
			name: 'Noche de cumbia',
			startsAt: '2027-03-07T01:30:00.000Z',
			description: 'Two bands.'
		});
		if (!created.ok) throw new Error(created.error.code);
		const ready = await gateway.patchDraft(member(BUSINESS_ID), created.value.id, {
			version: created.value.version,
			venue: { name: 'Casa de la Música', city: 'Quito' },
			seatMap: {
				blocks: [{ id: 'pista', kind: 'standing', name: 'Pista', capacity: 80, priceCents: 1500 }]
			},
			limits: { onePerAccount: true }
		});
		if (!ready.ok) throw new Error(ready.error.code);
		const done = await gateway.publishEvent(member(BUSINESS_ID), created.value.id);
		if (!done.ok) throw new Error(done.error.code);
		const read = await gateway.getDraft(member(BUSINESS_ID), created.value.id);
		if (!read.ok) throw new Error(read.error.code);
		return read.value;
	}

	const post = async (token: string, id: string, body: Record<string, string>) => {
		const form = new FormData();
		for (const [k, v] of Object.entries(body)) form.set(k, v);
		const url = `http://studio.test/studio/events/${id}`;
		try {
			return await actions.details({
				params: { id },
				locals: { session: { token, roles: ['business'] } },
				fetch: globalThis.fetch,
				cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
				url: new URL(url),
				request: new Request(url, { method: 'POST', body: form })
			} as never);
		} catch (e) {
			if (isRedirect(e)) return { redirect: e.location };
			if (isHttpError(e)) return { error: e.status };
			throw e;
		}
	};
	const details = (version: number, name = 'Noche de cumbia II') => ({
		name,
		date: '2027-03-06',
		time: '21:00',
		description: 'Doors at 19:00.',
		version: String(version)
	});

	it('shows status, date, venue, tickets left and the absolute public link', async () => {
		const event = await published();
		const page = (await resume(member(BUSINESS_ID), event.id)) as {
			event: Record<string, unknown>;
			left: number | null;
			publicUrl: string;
		};
		expect(page.event).toMatchObject({
			status: 'published',
			name: 'Noche de cumbia',
			venue: { name: 'Casa de la Música', city: 'Quito' },
			description: 'Two bands.',
			capacity: 80,
			version: event.version
		});
		expect(page.left).toBeGreaterThan(0);
		expect(page.left).toBeLessThanOrEqual(80);
		expect(page.publicUrl).toBe(`http://studio.test/events/${event.slug}`);
		expect(await resume(member(QUIET_BUSINESS_ID), event.id)).toEqual({ error: 404 });
	});

	it('saves the details at the version read and the public page shows them; a stale save is refused', async () => {
		const event = await published();
		const saved = await post(member(BUSINESS_ID), event.id, details(event.version));
		expect(saved).toEqual({ saved: true, version: event.version + 1 });
		const pub = await gateway.getEventBySlug(event.slug);
		expect(pub.ok && [pub.value.name, pub.value.description, pub.value.startsAt]).toEqual([
			'Noche de cumbia II',
			'Doors at 19:00.',
			'2027-03-07T02:00:00.000Z'
		]);
		expect(await post(member(BUSINESS_ID), event.id, details(event.version, 'Late'))).toMatchObject(
			{
				status: 409,
				data: { failure: 'conflict', values: { name: 'Late' } }
			}
		);
	});

	it('bad details are named and nothing is saved; another business gets the designed 404', async () => {
		const event = await published();
		expect(
			await post(member(BUSINESS_ID), event.id, { ...details(event.version), name: '' })
		).toMatchObject({ status: 400, data: { failure: 'invalid', issues: ['name'] } });
		expect(await post(member(QUIET_BUSINESS_ID), event.id, details(event.version))).toEqual({
			error: 404
		});
		const read = await gateway.getDraft(member(BUSINESS_ID), event.id);
		expect(read.ok && [read.value.name, read.value.version]).toEqual([
			'Noche de cumbia',
			event.version
		]);
	});
});

describe('an event an admin cancelled (C23, F6 c5)', () => {
	it('tells the business when and why, as buyers read it; one on sale has no reason', async () => {
		expect(await resume(member(BUSINESS_ID), mixedEvent.id)).toMatchObject({
			event: { status: 'published', cancellation: null }
		});
		cancelEvent(mixedEvent.id, { id: 'admin-1', email: 'admin@sample.test' }, 'The artist is ill.');
		expect(await resume(member(BUSINESS_ID), mixedEvent.id)).toMatchObject({
			event: {
				status: 'cancelled',
				cancellation: { at: expect.any(String), reason: 'The artist is ill.' }
			},
			left: null
		});
	});
});
