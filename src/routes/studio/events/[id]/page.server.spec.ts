import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../mocks/handlers.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../mocks/node.js';
import { resetCatalog } from '../../../../mocks/catalog.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');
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

	it('a published event is shown here with its public page, not resumed (F3 slice e)', async () => {
		const created = await gateway.createDraft(member(BUSINESS_ID), {
			name: 'Noche de cumbia',
			startsAt: '2027-03-07T01:30:00.000Z'
		});
		if (!created.ok) throw new Error(created.error.code);
		const id = created.value.id;
		const ready = await gateway.patchDraft(member(BUSINESS_ID), id, {
			version: created.value.version,
			venue: { name: 'Casa de la Música', city: 'Quito' },
			seatMap: {
				blocks: [{ id: 'pista', kind: 'standing', name: 'Pista', capacity: 80, priceCents: 1500 }]
			},
			limits: { onePerAccount: true }
		});
		if (!ready.ok) throw new Error(ready.error.code);
		expect((await gateway.publishEvent(member(BUSINESS_ID), id)).ok).toBe(true);
		expect(await resume(member(BUSINESS_ID), id)).toEqual({
			event: { status: 'published', name: 'Noche de cumbia', slug: created.value.slug }
		});
		expect(await resume(member(QUIET_BUSINESS_ID), id)).toEqual({ error: 404 });
	});
});
