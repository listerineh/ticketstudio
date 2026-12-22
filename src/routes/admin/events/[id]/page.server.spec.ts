import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../../../mocks/handlers.js';
import { BUSINESS_ID, mockJwt, sample } from '../../../../mocks/fixtures.js';
import { resetAccounts } from '../../../../mocks/accounts.js';
import { DRAFT_EVENT_ID, adminEvent, resetCatalog } from '../../../../mocks/catalog.js';
import { resetHolds } from '../../../../mocks/holds.js';
import { mockGateway } from '../../../../mocks/node.js';
import { mixedEvent } from '../../../../mocks/venues.js';
import { UnpublishInput } from '#lib/api/schemas.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');
const unpublishPage = await import('./unpublish/+page.server.js');
const { REASON_MAX } = await import('./reason.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	resetCatalog();
	resetHolds();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const ADMIN_EMAIL = 'admin@sample.test';
const session = {
	token: mockJwt('admin-1', ['admin'], 900, Date.now(), { email: ADMIN_EMAIL }),
	roles: ['admin']
};
const base = (id: string, path = '', search = '') => ({
	locals: { session },
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test/admin/events/${id}${path}${search}`),
	params: { id },
	setHeaders: vi.fn(),
	parent: vi.fn(async () => ({}))
});

type Loaded = {
	event: { id: string; name: string; status: string; business: string | null; slug: string };
	history: { actor: string; action: string; reason: string }[] | null;
	unpublished: boolean;
};
const open = async (id: string, search = '') =>
	(await load(base(id, '', search) as never)) as Loaded;
const thrown = async (run: () => unknown) => {
	try {
		await run();
	} catch (e) {
		return e as { status: number; location?: string };
	}
	throw new Error('expected it to throw');
};
const post = (id: string, reason: string | null) => {
	const body = new FormData();
	if (reason !== null) body.set('reason', reason);
	return unpublishPage.actions.default({
		...base(id, '/unpublish'),
		request: new Request(`http://studio.test/admin/events/${id}/unpublish`, {
			method: 'POST',
			body
		})
	} as never);
};

describe('an event’s console page (F6 b5, C21 by id, C24)', () => {
	it('shows the facts, the business by name and an empty history', async () => {
		const page = await open(mixedEvent.id);
		expect(page.event).toMatchObject({
			id: mixedEvent.id,
			name: mixedEvent.name,
			status: 'published',
			slug: mixedEvent.slug,
			business: sample.business.name
		});
		expect(adminEvent(mixedEvent.id)?.businessId).toBe(BUSINESS_ID);
		expect(page.history).toEqual([]);
		expect(page.unpublished).toBe(false);
	});

	it('is 404 for an unknown event or an id that is not one', async () => {
		expect((await thrown(() => open('e0000000-0000-4000-8000-0000000000ff'))).status).toBe(404);
		expect((await thrown(() => open('not-an-id'))).status).toBe(404);
	});

	it('still shows the event when the audit log cannot be read; a failing catalog is a 503', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/audit`, () => errorResponse(503, 'unavailable', 'down'))
		);
		const page = await open(mixedEvent.id);
		expect(page.event.name).toBe(mixedEvent.name);
		expect(page.history).toBeNull();
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/events/:id`, () => errorResponse(503, 'unavailable', 'down'))
		);
		expect((await thrown(() => open(mixedEvent.id))).status).toBe(503);
	});
});

describe('Unpublish (F6 b5, C22), the action behind the dialog and its own page', () => {
	it('keeps the same limit as C22', () => {
		expect(UnpublishInput.safeParse({ reason: 'x'.repeat(REASON_MAX) }).success).toBe(true);
		expect(UnpublishInput.safeParse({ reason: 'x'.repeat(REASON_MAX + 1) }).success).toBe(false);
	});

	it('refuses an empty or too long reason, and gives back what was typed', async () => {
		expect(await post(mixedEvent.id, '   ')).toMatchObject({
			status: 400,
			data: { failure: 'invalid', reason: '   ' }
		});
		expect(await post(mixedEvent.id, null)).toMatchObject({
			status: 400,
			data: { failure: 'invalid' }
		});
		expect(await post(mixedEvent.id, 'x'.repeat(REASON_MAX + 1))).toMatchObject({ status: 400 });
		expect(adminEvent(mixedEvent.id)?.status).toBe('published');
	});

	it('unpublishes, goes back to the event, which says so and shows the row', async () => {
		const done = await thrown(() => post(mixedEvent.id, '  The venue cancelled.  '));
		expect(done).toMatchObject({
			status: 303,
			location: `/admin/events/${mixedEvent.id}?unpublished`
		});
		const page = await open(mixedEvent.id, '?unpublished');
		expect(page.event.status).toBe('draft');
		expect(page.unpublished).toBe(true);
		expect(page.history).toEqual([
			{
				id: expect.any(String),
				at: expect.any(String),
				actor: ADMIN_EMAIL,
				action: 'event.unpublished',
				reason: 'The venue cancelled.'
			}
		]);
	});

	it('says when the event is no longer on sale, and its page sends a draft back', async () => {
		await thrown(() => post(mixedEvent.id, 'First.'));
		expect(await post(mixedEvent.id, 'Again.')).toMatchObject({
			status: 409,
			data: { failure: 'not_published', reason: 'Again.' }
		});
		const sent = await thrown(() =>
			unpublishPage.load(base(DRAFT_EVENT_ID, '/unpublish') as never)
		);
		expect(sent).toMatchObject({ status: 303, location: `/admin/events/${DRAFT_EVENT_ID}` });
	});
});
