import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../../mocks/handlers.js';
import { BUSINESS_ID, mockJwt, sample } from '../../../mocks/fixtures.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { DRAFT_EVENT_ID, resetCatalog } from '../../../mocks/catalog.js';
import { mockGateway } from '../../../mocks/node.js';
import { ADMIN_EVENT_QUERY } from '#lib/api/schemas.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');
const { QUERY_MAX, filtersOf, listHref } = await import('./filters.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	resetCatalog();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const request = (search = '') => ({
	locals: { session: { token: mockJwt('admin-1', ['admin'], 900, Date.now()), roles: ['admin'] } },
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test/admin/events${search}`),
	setHeaders: vi.fn(),
	parent: vi.fn(async () => ({}))
});

type Loaded = {
	filters: { status: string; q: string; business: string };
	events:
		| {
				id: string;
				status: string;
				startsAt: string;
				businessId: string;
				business: string | null;
		  }[]
		| null;
	nextCursor: string | null;
	more: boolean;
};
const list = async (search = '') => (await load(request(search) as never)) as Loaded;
const redirected = async (search: string) => {
	try {
		await list(search);
	} catch (e) {
		return (e as { location?: string }).location;
	}
	return undefined;
};

describe('the console’s events (F6 b4, C21 with C20’s names)', () => {
	it('lists every event latest first, each named with its business', async () => {
		const page = await list();
		expect(page.events?.length).toBeGreaterThan(1);
		const dates = page.events!.map((e) => Date.parse(e.startsAt));
		expect(dates).toEqual([...dates].sort((a, b) => b - a));
		const mine = page.events!.filter((e) => e.businessId === BUSINESS_ID);
		expect(mine.length).toBeGreaterThan(0);
		expect(mine.every((e) => e.business === sample.business.name)).toBe(true);
		// The mock's past event belongs to a business C20 does not know: the row stays, unnamed.
		expect(page.events!.some((e) => e.businessId !== BUSINESS_ID && e.business === null)).toBe(
			true
		);
		expect(page.filters).toEqual({ status: '', q: '', business: '' });
	});

	it('filters by status, name and business from the URL; nonsense is no filter', async () => {
		const drafts = await list('?status=draft');
		expect(drafts.events!.map((e) => e.status)).toEqual(drafts.events!.map(() => 'draft'));
		expect(drafts.events!.some((e) => e.id === DRAFT_EVENT_ID)).toBe(true);
		const mine = await list(`?business=${BUSINESS_ID}`);
		expect(mine.events!.every((e) => e.businessId === BUSINESS_ID)).toBe(true);
		expect((await list('?q=zzzz-nothing')).events).toEqual([]);
		expect(filtersOf(new URL('http://s/admin/events?status=open&business=x&q=%20 %20'))).toEqual({
			status: '',
			q: '',
			business: ''
		});
		expect(filtersOf(new URL(`http://s/?q=${'a'.repeat(90)}`)).q).toHaveLength(80);
		expect(QUERY_MAX).toBe(ADMIN_EVENT_QUERY.max);
	});

	it('pages by catalog’s cursor; a bad cursor goes back to the first page with the filters', async () => {
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/events`, ({ request }) =>
				new URL(request.url).searchParams.get('cursor')
					? errorResponse(400, 'invalid_cursor', 'invalid cursor')
					: HttpResponse.json({ items: [], nextCursor: 'next-1' })
			)
		);
		expect((await list('?status=draft')).nextCursor).toBe('next-1');
		expect(await redirected('?status=draft&cursor=broken')).toBe(
			listHref({ status: 'draft', q: '', business: '' })
		);
	});

	it('keeps the rows when the names fail, and says the list failed when C21 does', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/businesses`, () => errorResponse(503, 'unavailable', 'down'))
		);
		const unnamed = await list();
		expect(unnamed.events!.every((e) => e.business === null)).toBe(true);
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/events`, () => errorResponse(503, 'unavailable', 'down'))
		);
		expect(await list('?cursor=x')).toMatchObject({ events: null, more: true });
	});
});
