import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../mocks/handlers.js';
import { mockJwt } from '../../mocks/fixtures.js';
import { resetAccounts } from '../../mocks/accounts.js';
import { mockGateway } from '../../mocks/node.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const admin = () => mockJwt('admin-1', ['admin'], 900, Date.now());

const request = (search = '', body?: Record<string, string>) => ({
	locals: { session: { token: admin(), roles: ['admin'] } },
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test/admin${search}`),
	setHeaders: vi.fn(),
	parent: vi.fn(async () => ({})),
	request: new Request('http://studio.test/admin?/create', {
		method: 'POST',
		body: new URLSearchParams(body ?? {})
	})
});

type Loaded = {
	businesses: { name: string; email: string }[] | null;
	nextCursor: string | null;
	more: boolean;
};
const list = async (search = '') => (await load(request(search) as never)) as Loaded;
const create = (body: Record<string, string>) =>
	actions.create(request('', body) as never) as Promise<
		{ created: { name: string; email: string } } | { status: number; data: Record<string, unknown> }
	>;

const valid = { name: 'Night hall', email: 'hall@sample.test', password: 'a-long-password-1' };

describe('the console’s businesses (F6 a4, C20)', () => {
	it('lists every business newest first, with its member', async () => {
		const page = await list();
		expect(page.businesses?.[0]).toEqual({
			id: expect.any(String),
			name: 'First night (sample data)',
			email: 'debut@sample.test',
			createdAt: '2026-12-04T12:00:00Z'
		});
		expect(page.businesses).toHaveLength(4);
		expect(page.nextCursor).toBeNull();
		expect(page.more).toBe(false);
	});

	it('creates one, which then heads the list', async () => {
		expect(await create(valid)).toEqual({
			created: { name: 'Night hall', email: 'hall@sample.test' }
		});
		expect((await list()).businesses?.[0]).toMatchObject({
			name: 'Night hall',
			email: 'hall@sample.test'
		});
	});

	it('names every wrong field at once, and never sends the password back', async () => {
		const refused = (await create({ name: ' ', email: 'nope', password: 'short' })) as {
			status: number;
			data: Record<string, unknown>;
		};
		expect(refused.status).toBe(400);
		expect(refused.data).toEqual({
			failure: 'invalid',
			fields: ['name', 'email', 'password'],
			values: { name: '', email: 'nope' }
		});
	});

	it('says a taken email on its field, with what was typed', async () => {
		const refused = (await create({ ...valid, email: 'organizer@sample.test' })) as {
			status: number;
			data: Record<string, unknown>;
		};
		expect(refused.status).toBe(409);
		expect(refused.data).toEqual({
			failure: 'taken',
			values: { name: 'Night hall', email: 'organizer@sample.test' }
		});
	});

	it('shows the designed error when identity is down, and a bad cursor starts again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/businesses`, () => errorResponse(503, 'unavailable', 'down'))
		);
		expect((await list()).businesses).toBeNull();
		mockGateway.resetHandlers();
		await expect(list('?cursor=nope')).rejects.toMatchObject({ status: 303, location: '/admin' });
	});
});
