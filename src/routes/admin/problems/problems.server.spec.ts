import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGateway } from '#lib/server/gateway.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { resetCatalog } from '../../../mocks/catalog.js';
import { mockJwt } from '../../../mocks/fixtures.js';
import { GATEWAY, errorResponse } from '../../../mocks/handlers.js';
import { mockGateway } from '../../../mocks/node.js';
import { DEAD_LETTER_ID, POISON_LETTER_ID, resetReporting } from '../../../mocks/reporting.js';
import { mixedEvent } from '../../../mocks/venues.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');
const { problemsHref, retryAction } = await import('./retry.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	resetCatalog();
	resetReporting();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const adminSession = () => ({
	token: mockJwt('admin-1', ['admin'], 900, Date.now(), { email: 'admin@sample.test' }),
	roles: ['admin']
});
const request = (search: string, session: object | null, form?: Record<string, string>) => {
	const url = new URL(`http://studio.test/admin/problems${search}`);
	return {
		locals: { session },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url,
		request: form && new Request(url, { method: 'POST', body: new URLSearchParams(form) }),
		setHeaders: vi.fn(),
		parent: vi.fn(async () => ({}))
	};
};
const caught = (e: unknown) => {
	if (isRedirect(e)) return { redirect: e.location };
	if (isHttpError(e)) return { error: e.status };
	throw e;
};
const open = async (search = '', session: object | null = adminSession()) => {
	try {
		return await load(request(search, session) as never);
	} catch (e) {
		return caught(e);
	}
};
const retry = async (form: Record<string, string>, session: object | null = adminSession()) => {
	try {
		const answer: unknown = await actions.retry!(request('?/retry', session, form) as never);
		return isActionFailure(answer) ? { status: answer.status, ...Object(answer.data) } : answer;
	} catch (e) {
		return caught(e);
	}
};
const down = () => errorResponse(503, 'unavailable', 'down');

describe('Problems (F6 d7, C26)', () => {
	it('lists what an admin can act on, newest first, and the failed payments', async () => {
		const page = await open();
		expect(page).toMatchObject({
			problems: [
				{ id: DEAD_LETTER_ID, kind: 'dead_letter', consumer: 'payments-refunds' },
				{ id: POISON_LETTER_ID, kind: 'dead_letter' }
			],
			failedPayments: { rows: [] },
			nextCursor: null,
			retried: false
		});
	});

	it('names each event once, and keeps the row when its name does not load', async () => {
		const asked: string[] = [];
		const refund = (id: string) => ({
			kind: 'refund_unfinished',
			id,
			at: '2026-12-22T15:30:00Z',
			orderId: id,
			eventId: mixedEvent.id,
			amountCents: 5000,
			currency: 'USD',
			cause: 'event_cancelled'
		});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/reports/problems`, () =>
				HttpResponse.json({
					failedPayments: { from: '2026-12-16', to: '2026-12-22', rows: [] },
					items: [refund(DEAD_LETTER_ID), refund(POISON_LETTER_ID)],
					nextCursor: null
				})
			),
			http.get(`${GATEWAY}/v1/admin/events/:id`, ({ params }) => {
				asked.push(String(params.id));
			})
		);
		expect(await open()).toMatchObject({
			problems: [{ event: mixedEvent.name }, { event: mixedEvent.name }]
		});
		expect(asked).toEqual([mixedEvent.id]);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(http.get(`${GATEWAY}/v1/admin/events/:id`, down));
		expect(await open()).toMatchObject({ problems: [{ event: null }, { event: null }] });
	});

	it('a stale cursor goes to the first page; a failure says so; nobody logs in first', async () => {
		expect(await open('?cursor=nope')).toEqual({ redirect: '/admin/problems' });
		expect(await open('', null)).toMatchObject({
			redirect: expect.stringContaining('/auth/login')
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(http.get(`${GATEWAY}/v1/admin/reports/problems`, down));
		expect(await open()).toMatchObject({ problems: null, failedPayments: null });
	});
});

describe('sending a message again', () => {
	it('takes a reason, and the message leaves the list; a second time is refused', async () => {
		const form = { id: DEAD_LETTER_ID, reason: 'The provider is back.' };
		expect(await retry(form)).toEqual({ redirect: '/admin/problems?retried' });
		const page = (await open('?retried')) as { problems: { id: string }[]; retried: boolean };
		expect(page.retried).toBe(true);
		expect(page.problems.map((p) => p.id)).not.toContain(DEAD_LETTER_ID);
		expect(await retry(form)).toEqual({ status: 409, failure: 'already_retried' });
	});

	it('gives a blank reason, or one that could not be sent, back on its own row', async () => {
		expect(await retry({ id: DEAD_LETTER_ID, reason: '   ' })).toEqual({
			status: 400,
			failure: 'invalid',
			id: DEAD_LETTER_ID,
			reason: '   '
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(http.post(`${GATEWAY}/v1/admin/reports/problems/:id/retry`, down));
		expect(await retry({ id: DEAD_LETTER_ID, reason: 'Again.' })).toEqual({
			status: 503,
			failure: 'unavailable',
			id: DEAD_LETTER_ID,
			reason: 'Again.'
		});
	});

	it('says an unknown problem is gone, and asks nobody’s session to log in', async () => {
		const reason = 'x';
		const gone = { status: 404, failure: 'gone' };
		expect(await retry({ id: 'nope', reason })).toEqual(gone);
		expect(await retry({ id: 'f0000000-0000-4000-8000-0000000000ff', reason })).toEqual(gone);
		expect(await retry({ id: DEAD_LETTER_ID, reason }, null)).toMatchObject({
			redirect: expect.stringContaining('/auth/login')
		});
	});

	it('posts to the page it is on, at its row', () => {
		expect(problemsHref('a b')).toBe('/admin/problems?cursor=a+b');
		expect(retryAction('p1', '')).toBe('?/retry#p1');
		expect(retryAction('p1', 'c1')).toBe('?/retry&cursor=c1#p1');
	});
});
