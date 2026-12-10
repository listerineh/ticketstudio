import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../mocks/handlers.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../mocks/fixtures.js';
import { DRAFT_EVENT_ID, resetCatalog } from '../../mocks/catalog.js';
import { mockGateway } from '../../mocks/node.js';
import { MIXED_EVENT_ID } from '../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('$app/env/private', () => ({ STUDIO_PAGE_SIZE: 2 }));
vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');
type StudioEventRow = import('./+page.server.js').StudioEventRow;

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetCatalog();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const member = (business: string) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

type Loaded = { events: StudioEventRow[] | null; nextCursor: string | null; more: boolean };
async function run(token: string, search = ''): Promise<Loaded> {
	const event = {
		locals: { session: { token, roles: ['business'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL(`http://studio.test/studio${search}`),
		setHeaders: vi.fn(),
		parent: vi.fn(async () => ({}))
	};
	return (await load(event as never)) as Loaded;
}

describe('the Studio list load (T2)', () => {
	it('my events newest first: a draft is not on sale, a published one has its tickets left', async () => {
		const first = await run(member(BUSINESS_ID));
		expect(first.events?.map((e) => [e.id, e.status])).toEqual([
			[DRAFT_EVENT_ID, 'draft'],
			[expect.any(String), 'published']
		]);
		expect(first.events?.[0]?.left).toBeNull();
		expect(first.events?.[1]?.left).toEqual(expect.any(Number));
		expect(first.nextCursor).toEqual(expect.any(String));
		const second = await run(
			member(BUSINESS_ID),
			`?cursor=${encodeURIComponent(first.nextCursor ?? '')}`
		);
		expect(second.more).toBe(true);
		expect(second.events?.map((e) => e.status)).toEqual(['published', 'published']);
		expect(second.events?.map((e) => e.id)).toContain(MIXED_EVENT_ID);
		expect(second.nextCursor).toBeNull();
	});

	it('reads inventory for published events only, and a failed read shows the row without a count', async () => {
		const asked: string[] = [];
		mockGateway.use(
			http.get(`${GATEWAY}/v1/inventory/events/:id/availability`, ({ params }) => {
				asked.push(String(params.id));
				return errorResponse(503, 'unavailable', 'inventory is down');
			})
		);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { events } = await run(member(BUSINESS_ID));
		expect(asked).not.toContain(DRAFT_EVENT_ID);
		expect(asked).toHaveLength(1);
		expect(events?.map((e) => e.left)).toEqual([null, null]);
	});

	it('another business has none of them: the empty list', async () => {
		expect(await run(member(QUIET_BUSINESS_ID))).toEqual({
			events: [],
			nextCursor: null,
			more: false
		});
	});

	it('the gateway did not answer: the error state; a cursor not ours starts again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/business/events`, () =>
				errorResponse(503, 'unavailable', 'catalog is down')
			)
		);
		expect(await run(member(BUSINESS_ID))).toEqual({ events: null, nextCursor: null, more: false });
		mockGateway.resetHandlers();
		await expect(run(member(BUSINESS_ID), '?cursor=not-ours')).rejects.toMatchObject({
			status: 303,
			location: '/studio'
		});
	});
});
