import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../../mocks/handlers.js';
import {
	BUSINESS_ID,
	EVENT_ID,
	QUIET_BUSINESS_ID,
	mockJwt
} from '../../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../../mocks/node.js';
import { DRAFT_EVENT_ID, resetCatalog } from '../../../../../mocks/catalog.js';
import { createReferral, resetReferrals } from '../../../../../mocks/referrals.js';
import { MIXED_EVENT_ID } from '../../../../../mocks/sample-events.js';
import { createGateway } from '#lib/server/gateway.js';
import type { ReferralRow } from './+page.server.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetCatalog();
	resetReferrals();
});
afterAll(() => mockGateway.close());

const member = (business = BUSINESS_ID) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

const base = (id: string, token: string, search = '') => ({
	params: { id },
	locals: { session: { token, roles: ['business'] } },
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test/studio/events/${id}/referrals${search}`),
	parent: vi.fn(async () => ({})),
	setHeaders: vi.fn()
});

type Loaded = {
	event: { id: string; currency: string };
	codes: ReferralRow[] | null;
	nextCursor: string | null;
};

const settle = async <T>(run: () => Promise<T>) => {
	try {
		return await run();
	} catch (e) {
		if (isRedirect(e)) return { redirect: e.location };
		if (isHttpError(e)) return { error: e.status };
		throw e;
	}
};

const open = (id: string, token = member(), search = '') =>
	settle(async () => (await load(base(id, token, search) as never)) as Loaded);

const post = (action: 'create' | 'toggle', fields: Record<string, string>, token = member()) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	const request = new Request(`http://studio.test/studio/events/${EVENT_ID}/referrals`, {
		method: 'POST',
		body
	});
	return settle(async () => {
		const result = await actions[action]({ ...base(EVENT_ID, token), request } as never);
		return isActionFailure(result)
			? { status: result.status, ...(result.data as unknown as object) }
			: result;
	});
};

describe('an event’s referral codes in the Studio (a4)', () => {
	it('lists the codes newest first, each with its /r/ link', async () => {
		const page = await open(EVENT_ID);
		if (!('codes' in page) || !page.codes) throw new Error('no codes');
		expect(page.event).toMatchObject({ id: EVENT_ID, currency: 'USD' });
		expect(page.codes.map((c) => [c.code, c.url])).toEqual([
			['RADIO-K7Q', 'http://studio.test/r/RADIO-K7Q'],
			['INSTAGRAM', 'http://studio.test/r/INSTAGRAM']
		]);
		expect(page.nextCursor).toBeNull();
	});

	it('warns on a code that leaves one ticket under 50 cents, naming the prices (F7 b4)', async () => {
		for (const [code, discount] of [
			['NEARLY', { kind: 'percent', percent: 99 }],
			['PISTA-20C', { kind: 'fixed', amountCents: 1480 }],
			['ALL-FREE', { kind: 'percent', percent: 100 }],
			['NO-DISCOUNT', null]
		] as const)
			expect(
				createReferral(
					MIXED_EVENT_ID,
					{ code, label: code, discount, maxTickets: null },
					BUSINESS_ID
				).ok
			).toBe(true);
		const page = await open(MIXED_EVENT_ID);
		if (!('codes' in page) || !page.codes) throw new Error('no codes');
		const warning = Object.fromEntries(page.codes.map((c) => [c.code, c.warning]));
		expect(warning.NEARLY).toContain('$15, $25, or $35');
		expect(warning.NEARLY).toContain('$0.50');
		expect(warning['PISTA-20C']).toContain('One ticket at $15 would');
		expect([warning['ALL-FREE'], warning['NO-DISCOUNT']]).toEqual([null, null]);
	});

	it('a draft goes back to its page; another business’s event is a 404; a bad cursor restarts', async () => {
		expect(await open(DRAFT_EVENT_ID)).toEqual({ redirect: `/studio/events/${DRAFT_EVENT_ID}` });
		expect(await open(EVENT_ID, member(QUIET_BUSINESS_ID))).toEqual({ error: 404 });
		expect(await open('not-a-uuid')).toEqual({ error: 404 });
		expect(await open(EVENT_ID, member(), '?cursor=nope')).toEqual({
			redirect: `/studio/events/${EVENT_ID}/referrals`
		});
	});

	it('creates a code, suggesting one when it is left empty', async () => {
		expect(await post('create', { label: 'Ana', code: 'ana-radio', discount: 'none' })).toEqual({
			created: 'ANA-RADIO'
		});
		const suggested = await post('create', {
			label: 'Radio Cuenca',
			code: '',
			discount: 'fixed',
			amount: '5'
		});
		expect(suggested).toEqual({ created: expect.stringMatching(/^RADIO-CUENCA-[A-Z2-9]{3}$/) });
	});

	it('a suggestion someone took meanwhile is suggested again', async () => {
		const again = await post('create', {
			label: 'Radio',
			code: 'RADIO-K7Q',
			suggested: '1',
			discount: 'none'
		});
		expect(again).toEqual({ created: expect.stringMatching(/^RADIO-[A-Z2-9]{3}$/) });
		expect(again).not.toEqual({ created: 'RADIO-K7Q' });
	});

	it('the 101st code of an event is too_many, with what was typed (slice d)', async () => {
		for (let n = 2; n < 100; n++)
			expect(await post('create', { label: 'Many', code: `MANY-${n}`, discount: 'none' })).toEqual({
				created: `MANY-${n}`
			});
		expect(
			await post('create', { label: 'Last', code: 'MANY-LAST', discount: 'none' })
		).toMatchObject({
			status: 409,
			failure: 'too_many',
			values: { label: 'Last', code: 'MANY-LAST' }
		});
	});

	it('a taken code keeps what was typed; a wrong field is named', async () => {
		const taken = await post('create', { label: 'Again', code: 'RADIO-K7Q', discount: 'none' });
		expect(taken).toMatchObject({
			status: 409,
			failure: 'taken',
			values: { label: 'Again', code: 'RADIO-K7Q' }
		});
		const wrong = await post('create', {
			label: 'X',
			code: 'ABCD',
			discount: 'percent',
			percent: '0'
		});
		expect(wrong).toMatchObject({ status: 400, failure: 'invalid', fields: ['percent'] });
	});

	it('turns a code off and on', async () => {
		expect(await post('toggle', { code: 'RADIO-K7Q', active: 'false' })).toEqual({
			toggled: 'RADIO-K7Q',
			active: false
		});
		expect(await post('toggle', { code: 'RADIO-K7Q', active: 'true' })).toMatchObject({
			active: true
		});
		expect(await post('toggle', { code: 'radio', active: 'maybe' })).toEqual({ error: 400 });
	});
});
