import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../../../mocks/handlers.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../../../mocks/node.js';
import { resetCatalog } from '../../../../../../mocks/catalog.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');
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
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const member = (business: string) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

const event = (token: string, id: string, step: string, body?: Record<string, string>) => {
	const form = new FormData();
	for (const [k, v] of Object.entries(body ?? {})) form.set(k, v);
	const url = `http://studio.test/studio/events/${id}/edit/${step}`;
	return {
		params: { id, step },
		locals: { session: { token, roles: ['business'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL(url),
		setHeaders: vi.fn(),
		parent: vi.fn(async () => ({})),
		request: new Request(url, { method: 'POST', body: form })
	};
};

/** Where a redirect goes, an HTTP error's status, or what the action returned. */
const outcome = async (run: () => unknown) => {
	try {
		return await run();
	} catch (e) {
		if (isRedirect(e)) return { redirect: e.location };
		if (isHttpError(e)) return { error: e.status };
		throw e;
	}
};

async function newDraft() {
	const created = await gateway.createDraft(member(BUSINESS_ID), {
		name: 'Noche de cumbia',
		startsAt: '2027-03-07T01:30:00.000Z'
	});
	if (!created.ok) throw new Error(created.error.code);
	return created.value;
}

const details = (version: number, name = 'Noche de cumbia II') => ({
	name,
	date: '2027-03-06',
	time: '21:00',
	description: 'Two bands.',
	version: String(version)
});

describe('a wizard step (T5, C11)', () => {
	it('loads my draft at its step; another business, or no such draft, is the designed 404', async () => {
		const draft = await newDraft();
		const mine = (await load(event(member(BUSINESS_ID), draft.id, 'details') as never)) as {
			draft: { id: string };
			step: string;
		};
		expect(mine).toMatchObject({ draft: { id: draft.id }, step: 'details' });
		expect(
			await outcome(() => load(event(member(QUIET_BUSINESS_ID), draft.id, 'details') as never))
		).toEqual({ error: 404 });
		expect(
			await outcome(() => load(event(member(BUSINESS_ID), 'nope', 'details') as never))
		).toEqual({ error: 404 });
	});

	it('saves the details at the version read, goes on to the layout, and refuses the stale one', async () => {
		const draft = await newDraft();
		const saved = await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', details(draft.version)) as never
			)
		);
		expect(saved).toEqual({ redirect: `/studio/events/${draft.id}/edit/layout` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value).toMatchObject({
			name: 'Noche de cumbia II',
			startsAt: '2027-03-07T02:00:00.000Z',
			description: 'Two bands.',
			version: draft.version + 1
		});
		const stale = await outcome(() =>
			actions.details(
				event(
					member(BUSINESS_ID),
					draft.id,
					'details',
					details(draft.version, 'Other tab')
				) as never
			)
		);
		expect(stale).toMatchObject({
			status: 409,
			data: { failure: 'conflict', values: { name: 'Other tab' } }
		});
	});

	it('an emptied description is removed', async () => {
		const draft = await newDraft();
		await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', details(draft.version)) as never
			)
		);
		await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', {
					...details(draft.version + 1),
					description: ''
				}) as never
			)
		);
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && 'description' in reread.value).toBe(false);
	});

	it('refuses bad details with every problem, keeping what was typed', async () => {
		const draft = await newDraft();
		const refused = await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', {
					...details(draft.version, ' '),
					date: '2020-01-01'
				}) as never
			)
		);
		expect(refused).toMatchObject({
			status: 400,
			data: { failure: 'invalid', issues: ['name', 'past'], values: { date: '2020-01-01' } }
		});
	});

	it('saves the limit and goes on to the review; nothing chosen is refused', async () => {
		const draft = await newDraft();
		const none = await outcome(() =>
			actions.limit(
				event(member(BUSINESS_ID), draft.id, 'limit', { version: String(draft.version) }) as never
			)
		);
		expect(none).toMatchObject({ status: 400, data: { failure: 'limit', issue: 'choose' } });
		const saved = await outcome(() =>
			actions.limit(
				event(member(BUSINESS_ID), draft.id, 'limit', {
					limit: 'per_order',
					maxPerOrder: '4',
					version: String(draft.version)
				}) as never
			)
		);
		expect(saved).toEqual({ redirect: `/studio/events/${draft.id}/edit/review` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value.limits).toEqual({ maxPerOrder: 4 });
	});

	it('another business cannot save my draft: the designed 404', async () => {
		const draft = await newDraft();
		expect(
			await outcome(() =>
				actions.limit(
					event(member(QUIET_BUSINESS_ID), draft.id, 'limit', {
						limit: 'one_per_account',
						version: String(draft.version)
					}) as never
				)
			)
		).toEqual({ error: 404 });
	});
});
