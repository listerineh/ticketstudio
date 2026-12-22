import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../../mocks/handlers.js';
import { BUSINESS_ID, mockJwt, sample } from '../../../mocks/fixtures.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { resetCatalog, unpublishEvent } from '../../../mocks/catalog.js';
import { mockGateway } from '../../../mocks/node.js';
import { DEAD_LETTER_ID, resetReporting } from '../../../mocks/reporting.js';
import { mixedEvent } from '../../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');
const { auditFiltersOf, auditHref } = await import('./filters.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	resetCatalog();
	resetReporting();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const ACTOR = { id: 'admin-1', email: 'admin@sample.test' };
const NOBODY = 'b0000000-0000-4000-8000-0000000000ff';

const request = (search = '', session: object | null = null) => ({
	locals: {
		session: session ?? {
			token: mockJwt('admin-1', ['admin'], 900, Date.now(), { email: ACTOR.email }),
			roles: ['admin']
		}
	},
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test/admin/audit${search}`),
	setHeaders: vi.fn(),
	parent: vi.fn(async () => ({}))
});
type Loaded = {
	only: { event: string | null; business: string | null };
	rows: { event: string; business: string | null; actor: string; reason: string }[] | null;
	nextCursor: string | null;
	more: boolean;
};
const read = async (search = '') => (await load(request(search) as never)) as Loaded;
const unpublish = (id: string, reason: string) =>
	expect(unpublishEvent(id, ACTOR, reason).ok).toBe(true);

describe('the audit log (F6 b6, C24 with C20’s names)', () => {
	it('is empty until an admin acts, then says who, what, to which event and why', async () => {
		expect((await read()).rows).toEqual([]);
		unpublish(mixedEvent.id, 'The venue cancelled.');
		const page = await read();
		expect(page.rows).toEqual([
			{
				id: expect.any(String),
				at: expect.any(String),
				actor: ACTOR.email,
				action: 'event.unpublished',
				reason: 'The venue cancelled.',
				message: null,
				eventId: mixedEvent.id,
				event: mixedEvent.name,
				businessId: BUSINESS_ID,
				business: sample.business.name
			}
		]);
		expect(page).toMatchObject({ only: { event: null, business: null }, more: false });
	});

	it('filters by event and by business, and names what it filters by, rows or not', async () => {
		expect(await read(`?event=${mixedEvent.id}`)).toMatchObject({
			rows: [],
			only: { event: mixedEvent.name }
		});
		unpublish(mixedEvent.id, 'One.');
		const byEvent = await read(`?event=${mixedEvent.id}`);
		expect(byEvent.rows).toHaveLength(1);
		expect(byEvent.only.event).toBe(mixedEvent.name);
		const byBusiness = await read(`?business=${BUSINESS_ID}`);
		expect(byBusiness.rows).toHaveLength(1);
		expect(byBusiness.only.business).toBe(sample.business.name);
		expect(await read(`?business=${NOBODY}`)).toMatchObject({
			rows: [],
			only: { business: null }
		});
	});

	it('passes the cursor on, and a stale one goes back to the first page, filters kept', async () => {
		const asked: string[] = [];
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/audit`, ({ request: r }) => {
				asked.push(new URL(r.url).search);
				return HttpResponse.json({ items: [], nextCursor: 'next-1' });
			})
		);
		expect(await read('?cursor=here')).toMatchObject({ nextCursor: 'next-1', more: true });
		expect(new URLSearchParams(asked[0]).get('cursor')).toBe('here');
		mockGateway.resetHandlers();
		await expect(read(`?business=${BUSINESS_ID}&cursor=nope`)).rejects.toMatchObject({
			status: 303,
			location: `/admin/audit?business=${BUSINESS_ID}`
		});
	});

	it('keeps the rows without the names, and says so when the log itself fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		unpublish(mixedEvent.id, 'One.');
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/businesses`, () => errorResponse(503, 'unavailable', 'down'))
		);
		expect((await read()).rows).toMatchObject([{ event: mixedEvent.name, business: null }]);
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/audit`, () => errorResponse(503, 'unavailable', 'down'))
		);
		expect((await read()).rows).toBeNull();
	});
});

describe('the audit log’s other lists (F6 d7)', () => {
	const admin = () => mockJwt(ACTOR.id, ['admin'], 900, Date.now(), { email: ACTOR.email });
	const gateway = () => createGateway({ baseUrl: GATEWAY, fetch: globalThis.fetch, strict: true });

	it('lists the businesses an admin created, which have no reason', async () => {
		expect((await read('?list=businesses')).rows).toEqual([]);
		const made = await gateway().createBusiness(admin(), {
			name: 'New hall',
			member: { email: 'hall@sample.test', password: 'sample-password-1' }
		});
		expect(made.ok).toBe(true);
		expect((await read('?list=businesses')).rows).toMatchObject([
			{ actor: ACTOR.email, action: 'business.created', business: 'New hall', reason: null }
		]);
		expect((await read()).rows).toEqual([]);
	});

	it('lists the retries with their reason, the message and its service', async () => {
		const done = await gateway().retryProblem(admin(), DEAD_LETTER_ID, { reason: 'Back up.' });
		expect(done.ok).toBe(true);
		expect((await read('?list=retries')).rows).toMatchObject([
			{
				actor: ACTOR.email,
				action: 'message.retried',
				reason: 'Back up.',
				message: 'orders.refund.requested → payments-refunds',
				businessId: null
			}
		]);
	});

	it('goes back to the list’s first page on a stale cursor, and says when it fails', async () => {
		await expect(read('?list=retries&cursor=nope')).rejects.toMatchObject({
			status: 303,
			location: '/admin/audit?list=retries'
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/audit/businesses`, () =>
				errorResponse(503, 'unavailable', 'down')
			)
		);
		expect((await read('?list=businesses')).rows).toBeNull();
	});
});

describe('the audit log’s URLs', () => {
	it('drops an id that is not one, and leaves blanks out', () => {
		const url = new URL(`http://x.test/admin/audit?event=nope&business=${BUSINESS_ID}`);
		expect(auditFiltersOf(url)).toEqual({
			list: 'events',
			event: '',
			business: BUSINESS_ID
		});
		expect(auditHref({ event: '', business: BUSINESS_ID }, 'c1')).toBe(
			`/admin/audit?business=${BUSINESS_ID}&cursor=c1`
		);
		expect(auditHref({})).toBe('/admin/audit');
	});

	it('keeps the list, which has no filters of its own but the events’', () => {
		const url = new URL(`http://x.test/admin/audit?list=retries&business=${BUSINESS_ID}`);
		expect(auditFiltersOf(url)).toEqual({ list: 'retries', event: '', business: '' });
		expect(auditFiltersOf(new URL('http://x.test/admin/audit?list=nope')).list).toBe('events');
		expect(auditHref({ list: 'businesses' }, 'c1')).toBe('/admin/audit?list=businesses&cursor=c1');
		expect(auditHref({ list: 'events' })).toBe('/admin/audit');
	});
});
