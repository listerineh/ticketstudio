import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GATEWAY, errorResponse } from '../../mocks/handlers.js';
import { BUSINESS_ID, EVENT_ID } from '../../mocks/fixtures.js';
import { mockGateway } from '../../mocks/node.js';
import { patchReferral, resetReferrals, sampleReferral, visitsOf } from '../../mocks/referrals.js';
import { createGateway } from './gateway.js';
import {
	PREVIEW_HASH,
	REFERRAL_MAX_EVENTS,
	type LinkRequest,
	createLinkLimiter,
	isPersonOpening,
	openLink,
	readReferrals,
	rememberReferral,
	visitorHash,
	visitorId
} from './referral-link.js';

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetReferrals();
});
afterAll(() => mockGateway.close());

const CHROME =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const VID = '3f2b8c1e-9a4d-4e7f-8b2a-6c5d4e3f2a1b';
const OTHER_EVENT = 'e0000000-0000-4000-8000-0000000000aa';

const headers = (h: Record<string, string> = {}) => new Headers({ 'user-agent': CHROME, ...h });
const request = (over: Partial<LinkRequest> = {}): LinkRequest => ({
	code: 'radio-k7q',
	method: 'GET',
	headers: headers(),
	client: '203.0.113.7',
	cookies: {},
	...over
});
const deps = (over: { log?: (m: string) => void } = {}) => ({
	visit: createGateway({ baseUrl: GATEWAY }).visitReferral,
	limit: createLinkLimiter(),
	...over
});

describe('the visitor', () => {
	it('keeps an id it set before and replaces one that is not ours', () => {
		expect(visitorId(VID)).toEqual({ id: VID, fresh: false });
		for (const cookie of [undefined, '', 'not-an-id', `${VID}x`]) {
			const v = visitorId(cookie);
			expect(v.fresh).toBe(true);
			expect(v.id).toMatch(/^[0-9a-f-]{36}$/);
		}
	});

	it('is sent as a SHA-256 in hex, never the id itself', () => {
		// echo -n abc | shasum -a 256
		expect(visitorHash('abc')).toBe(
			'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
		);
		expect(PREVIEW_HASH).toMatch(/^[0-9a-f]{64}$/);
	});
});

describe('who is opening the link (decision 4)', () => {
	it('a person: a browser GET', () => {
		expect(isPersonOpening('GET', headers())).toBe(true);
	});

	it('not a person: HEAD, link previewers and crawlers, prefetch and prerender', () => {
		expect(isPersonOpening('HEAD', headers())).toBe(false);
		for (const ua of [
			'WhatsApp/2.23.20.0 A',
			'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
			'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
			'Twitterbot/1.0',
			'TelegramBot (like TwitterBot)',
			'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
			'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
			'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
		])
			expect(isPersonOpening('GET', headers({ 'user-agent': ua })), ua).toBe(false);
		expect(isPersonOpening('GET', headers({ purpose: 'prefetch' }))).toBe(false);
		expect(isPersonOpening('GET', headers({ 'sec-purpose': 'prefetch;prerender' }))).toBe(false);
	});
});

describe('the codes remembered per event (decision 2)', () => {
	it('the last link per event wins and moves to the end', () => {
		let cookie = rememberReferral(undefined, EVENT_ID, 'RADIO-K7Q');
		cookie = rememberReferral(cookie, OTHER_EVENT, 'OTHER-123');
		cookie = rememberReferral(cookie, EVENT_ID, 'INSTAGRAM');
		expect(readReferrals(cookie)).toEqual([
			[OTHER_EVENT, 'OTHER-123'],
			[EVENT_ID, 'INSTAGRAM']
		]);
	});

	it(`keeps at most ${REFERRAL_MAX_EVENTS} events, dropping the oldest, and ignores junk`, () => {
		let cookie: string | undefined = 'junk,:,nope:CODE-1,' + `${EVENT_ID}:lower`;
		const ids = Array.from(
			{ length: REFERRAL_MAX_EVENTS + 2 },
			(_, i) => `e0000000-0000-4000-8000-${String(i).padStart(12, '0')}`
		);
		for (const id of ids) cookie = rememberReferral(cookie, id, 'CODE-1');
		const kept = readReferrals(cookie);
		expect(kept).toHaveLength(REFERRAL_MAX_EVENTS);
		expect(kept[0][0]).toBe(ids[2]);
		expect(kept.at(-1)![0]).toBe(ids.at(-1));
	});
});

describe('the limit on /r (decision 6)', () => {
	it('30 a minute per address, then the wait; another address and the next minute pass', () => {
		let t = 0;
		const limit = createLinkLimiter({ now: () => t });
		for (let i = 0; i < 30; i++) expect(limit('a').allowed).toBe(true);
		t = 15_000;
		expect(limit('a')).toEqual({ allowed: false, retryAfter: 45 });
		expect(limit('b').allowed).toBe(true);
		t = 60_000;
		expect(limit('a').allowed).toBe(true);
	});

	it('a full table forgets ended windows first, then the oldest', () => {
		let t = 0;
		const limit = createLinkLimiter({ limit: 1, maxKeys: 2, now: () => t });
		limit('a');
		limit('b');
		limit('c'); // full: 'a' (the oldest) is forgotten
		expect(limit('a').allowed).toBe(true);
		t = 60_000;
		expect(limit('d').allowed).toBe(true);
	});
});

describe('opening a link against the mock (decision 5)', () => {
	it('an active code: to the event, cookies set, the visit counted once a day', async () => {
		const first = await openLink(request({ cookies: { visitor: VID } }), deps());
		expect(first).toEqual({
			kind: 'event',
			slug: 'sample-night',
			visitorCookie: undefined, // the visitor already had one
			referralCookie: `${EVENT_ID}:RADIO-K7Q`
		});
		expect(visitsOf('RADIO-K7Q')).toBe(1);
		await openLink(request({ cookies: { visitor: VID } }), deps());
		expect(visitsOf('RADIO-K7Q')).toBe(1);

		const newcomer = await openLink(request(), deps());
		expect(newcomer.kind === 'event' && newcomer.visitorCookie).toMatch(/^[0-9a-f-]{36}$/);
		expect(visitsOf('RADIO-K7Q')).toBe(2);
	});

	it('a code that is off: to the event, nothing counted or remembered', async () => {
		patchReferral(EVENT_ID, sampleReferral.code, { active: false }, BUSINESS_ID);
		expect(await openLink(request(), deps())).toEqual({ kind: 'event', slug: 'sample-night' });
		expect(visitsOf('RADIO-K7Q')).toBe(0);
	});

	it('a previewer: to the event (its preview shows the show), no cookies, one visit a day at most', async () => {
		const bot = request({ headers: headers({ 'user-agent': 'WhatsApp/2.23' }) });
		expect(await openLink(bot, deps())).toEqual({ kind: 'event', slug: 'sample-night' });
		expect(await openLink(request({ method: 'HEAD' }), deps())).toEqual({
			kind: 'event',
			slug: 'sample-night'
		});
		expect(visitsOf('RADIO-K7Q')).toBe(1);
	});

	it('an unknown code, and one that cannot be a code, are the designed 404', async () => {
		expect(await openLink(request({ code: 'NOPE-1234' }), deps())).toEqual({ kind: 'not_found' });
		// Never asks promotions: the mock refuses unhandled requests, so a call would fail here.
		mockGateway.use(
			http.post(`${GATEWAY}/v1/referrals/:code/visits`, () => {
				throw new Error('asked promotions');
			})
		);
		for (const code of ['a!', 'abc', 'X'.repeat(21)])
			expect(await openLink(request({ code }), deps())).toEqual({ kind: 'not_found' });
	});

	it('promotions failing or slower than 1 s: home and a log line, never an error page', async () => {
		const logs: string[] = [];
		mockGateway.use(
			http.post(`${GATEWAY}/v1/referrals/:code/visits`, () =>
				errorResponse(503, 'upstream_unavailable')
			)
		);
		expect(await openLink(request(), deps({ log: (m) => logs.push(m) }))).toEqual({
			kind: 'home'
		});
		mockGateway.use(
			http.post(`${GATEWAY}/v1/referrals/:code/visits`, async () => {
				await delay(1500);
				return HttpResponse.json({});
			})
		);
		expect(await openLink(request(), deps({ log: (m) => logs.push(m) }))).toEqual({
			kind: 'home'
		});
		expect(logs).toHaveLength(2);
		expect(logs[0]).toContain('503 upstream_unavailable');
		expect(logs[1]).toContain('timeout');
	});

	it('over the limit: told to wait, promotions not asked', async () => {
		const limit = createLinkLimiter({ limit: 1 });
		await openLink(request(), { ...deps(), limit });
		const again = await openLink(request(), { ...deps(), limit });
		expect(again.kind).toBe('limited');
		expect(visitsOf('RADIO-K7Q')).toBe(1);
	});
});
