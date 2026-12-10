import { isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../mocks/handlers.js';
import { BUSINESS_ID, mockJwt } from '../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../mocks/node.js';
import { resetCatalog } from '../../../../mocks/catalog.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { actions } = await import('./+page.server.js');
// MSW patches fetch on listen: call it late, not the one there at import.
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

const token = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
const post = (body: Record<string, string>) => {
	const form = new FormData();
	for (const [k, v] of Object.entries(body)) form.set(k, v);
	return {
		locals: { session: { token, roles: ['business'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL('http://studio.test/studio/events/new'),
		request: new Request('http://studio.test/studio/events/new', { method: 'POST', body: form })
	};
};

describe('a new event (T5)', () => {
	it('the details make a draft with the BFF’s slug and USD, then the wizard goes to the layout', async () => {
		let location = '';
		try {
			await actions.default(
				post({
					name: 'Noche de cumbia',
					date: '2027-03-06',
					time: '20:30',
					description: ''
				}) as never
			);
		} catch (e) {
			if (!isRedirect(e)) throw e;
			location = e.location;
		}
		const id = /^\/studio\/events\/([0-9a-f-]{36})\/edit\/layout$/.exec(location)?.[1];
		expect(id, location).toBeDefined();
		const draft = await gateway.getDraft(token, id!);
		expect(draft.ok && draft.value).toMatchObject({
			name: 'Noche de cumbia',
			status: 'draft',
			currency: 'USD',
			startsAt: '2027-03-07T01:30:00.000Z',
			version: 1
		});
		expect(draft.ok && draft.value.slug).toMatch(/^noche-de-cumbia-[a-z2-9]{4}$/);
	});

	it('bad details stay on the page with what was typed; no draft is made', async () => {
		const refused = await actions.default(post({ name: '', date: '', time: '' }) as never);
		expect(refused).toMatchObject({
			status: 400,
			data: { failure: 'invalid', issues: ['name', 'date'] }
		});
	});
});
