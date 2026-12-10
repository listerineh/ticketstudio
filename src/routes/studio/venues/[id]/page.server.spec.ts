import { isHttpError } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../mocks/handlers.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../mocks/node.js';
import { SAMPLE_VENUE_ID, resetVenues, sampleVenue } from '../../../../mocks/venue-library.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetVenues();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const member = (business: string) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

const event = (token: string, body?: Record<string, string>, id = SAMPLE_VENUE_ID) => {
	const form = new FormData();
	for (const [k, v] of Object.entries(body ?? {})) form.set(k, v);
	return {
		params: { id },
		locals: { session: { token, roles: ['business'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL(`http://studio.test/studio/venues/${id}`),
		setHeaders: vi.fn(),
		parent: vi.fn(async () => ({})),
		request: new Request(`http://studio.test/studio/venues/${id}`, { method: 'POST', body: form })
	};
};

const post = (version: number, name = 'Renamed theatre') => ({
	name,
	address: sampleVenue.address,
	city: sampleVenue.city,
	layouts: JSON.stringify(sampleVenue.layouts),
	version: String(version)
});

const status = async (run: () => unknown) => {
	try {
		await run();
		return 'returned';
	} catch (e) {
		return isHttpError(e) ? e.status : e;
	}
};

describe('a venue page (T3, C10)', () => {
	it('loads my venue; another business gets the designed 404, never whose it is', async () => {
		const mine = (await load(event(member(BUSINESS_ID)) as never)) as { venue: { name: string } };
		expect(mine.venue.name).toBe(sampleVenue.name);
		expect(await status(() => load(event(member(QUIET_BUSINESS_ID)) as never))).toBe(404);
		expect(await status(() => load(event(member(BUSINESS_ID), {}, 'not-a-uuid') as never))).toBe(
			404
		);
	});

	it('saves at the version it was read at, then refuses the stale one as changed elsewhere', async () => {
		const first = await actions.default(
			event(member(BUSINESS_ID), post(sampleVenue.version)) as never
		);
		expect(first).toEqual({ saved: true });
		const stale = await actions.default(
			event(member(BUSINESS_ID), post(sampleVenue.version, 'Second tab')) as never
		);
		expect(stale).toMatchObject({ status: 409, data: { failure: 'conflict' } });
		const reread = (await load(event(member(BUSINESS_ID)) as never)) as { venue: { name: string } };
		expect(reread.venue.name).toBe('Renamed theatre');
	});

	it('names the fields to fix and keeps what was typed, without asking catalog', async () => {
		const result = await actions.default(
			event(member(BUSINESS_ID), { ...post(sampleVenue.version), name: ' ' }) as never
		);
		expect(result).toMatchObject({
			status: 400,
			data: { failure: 'invalid', fields: ['name'], values: { name: ' ' } }
		});
	});

	it('another business cannot save over my venue', async () => {
		expect(
			await status(() =>
				actions.default(event(member(QUIET_BUSINESS_ID), post(sampleVenue.version)) as never)
			)
		).toBe(404);
	});
});
