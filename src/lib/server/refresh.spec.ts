import type { Cookies } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockJwt } from '../../mocks/fixtures.js';
import { type Result, fail, ok } from '#lib/api/result.js';
import type { AccessToken } from '#lib/api/schemas.js';
import { SUCCESSOR_SECONDS, forgetTrades, resumeSession } from './refresh.js';
import { REFRESH_COOKIE, SESSION_COOKIE } from './session.js';

const NOW = 1_800_000_000;
const at = (seconds: number) => seconds * 1000;

/** Cookies backed by a map, as one request sees them. */
function jar(initial: Record<string, string>) {
	const values = new Map(Object.entries(initial));
	return {
		values,
		get: (name: string) => values.get(name),
		set: vi.fn((name: string, value: string) => void values.set(name, value)),
		delete: vi.fn((name: string) => void values.delete(name))
	} as unknown as Cookies & { values: Map<string, string> };
}

const pair = (sub = 'user-1'): AccessToken => ({
	access_token: mockJwt(sub, ['business'], 900, at(NOW), { business_id: 'biz-1' }),
	token_type: 'Bearer',
	expires_in: 900,
	refresh_token: 'refresh-2',
	refresh_expires_in: 3600
});

const trader = (answer: Result<AccessToken>) => vi.fn(async () => answer);

describe('resumeSession', () => {
	beforeEach(() => forgetTrades());

	it('leaves a token with time left alone', async () => {
		const token = mockJwt('user-1', ['buyer'], 900, at(NOW));
		const cookies = jar({ [SESSION_COOKIE]: token, [REFRESH_COOKIE]: 'refresh-1' });
		const trade = trader(ok(pair()));
		expect((await resumeSession(cookies, trade, NOW))?.token).toBe(token);
		expect(trade).not.toHaveBeenCalled();
	});

	it('renews a token with under a minute left, and stores the next pair', async () => {
		const cookies = jar({
			[SESSION_COOKIE]: mockJwt('user-1', ['business'], 900, at(NOW - 850)),
			[REFRESH_COOKIE]: 'refresh-1'
		});
		const trade = trader(ok(pair()));
		const session = await resumeSession(cookies, trade, NOW);
		expect(trade).toHaveBeenCalledWith('refresh-1');
		expect(session).toMatchObject({ userId: 'user-1', businessId: 'biz-1', expiresAt: NOW + 900 });
		expect(cookies.values.get(REFRESH_COOKIE)).toBe('refresh-2');
	});

	it('renews a session whose access cookie is already gone', async () => {
		const cookies = jar({ [REFRESH_COOKIE]: 'refresh-1' });
		const session = await resumeSession(cookies, trader(ok(pair())), NOW);
		expect(session?.userId).toBe('user-1');
		expect(cookies.values.has(SESSION_COOKIE)).toBe(true);
	});

	it('ends the session when the refresh token is refused', async () => {
		const cookies = jar({
			[SESSION_COOKIE]: mockJwt('user-1', ['buyer'], 900, at(NOW - 850)),
			[REFRESH_COOKIE]: 'refresh-1'
		});
		const trade = trader(
			fail({ kind: 'unauthorized', status: 401, code: 'invalid_refresh', message: 'no' })
		);
		expect(await resumeSession(cookies, trade, NOW)).toBeNull();
		expect(cookies.values.size).toBe(0);
	});

	it('keeps the access token while it lasts when the gateway cannot answer', async () => {
		const token = mockJwt('user-1', ['buyer'], 900, at(NOW - 850));
		const cookies = jar({ [SESSION_COOKIE]: token, [REFRESH_COOKIE]: 'refresh-1' });
		const trade = trader(
			fail({ kind: 'unavailable', status: 503, code: 'unavailable', message: 'down' })
		);
		expect((await resumeSession(cookies, trade, NOW))?.token).toBe(token);
		expect(cookies.values.get(REFRESH_COOKIE)).toBe('refresh-1');
	});

	it('spends a refresh token once when requests arrive together', async () => {
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		const trade = vi.fn(async () => {
			await gate;
			return ok(pair());
		});
		const stale = mockJwt('user-1', ['buyer'], 900, at(NOW - 850));
		const requests = [1, 2, 3].map(() =>
			resumeSession(jar({ [SESSION_COOKIE]: stale, [REFRESH_COOKIE]: 'refresh-1' }), trade, NOW)
		);
		release();
		const sessions = await Promise.all(requests);
		expect(trade).toHaveBeenCalledTimes(1);
		expect(sessions.every((s) => s?.expiresAt === NOW + 900)).toBe(true);
	});

	it('a spent token whose answer the browser lost trades its successor, for a while', async () => {
		const stale = mockJwt('user-1', ['buyer'], 900, at(NOW - 850));
		let n = 1;
		const trade = vi.fn(async () => ok({ ...pair(), refresh_token: `refresh-${++n}` }));
		const visit = (token: string, now: number) =>
			resumeSession(jar({ [SESSION_COOKIE]: stale, [REFRESH_COOKIE]: token }), trade, now);

		await visit('refresh-1', NOW); // answered refresh-2, which never reached the browser
		const back = jar({ [SESSION_COOKIE]: stale, [REFRESH_COOKIE]: 'refresh-1' });
		expect(await resumeSession(back, trade, NOW + 7)).not.toBeNull();
		expect(trade).toHaveBeenLastCalledWith('refresh-2');
		expect(back.values.get(REFRESH_COOKIE)).toBe('refresh-3');

		// The chain is followed, and a link older than the window is forgotten.
		await visit('refresh-1', NOW + 8);
		expect(trade).toHaveBeenLastCalledWith('refresh-3');
		await visit('refresh-1', NOW + 8 + SUCCESSOR_SECONDS + 1);
		expect(trade).toHaveBeenLastCalledWith('refresh-1');
	});

	it('a refused trade leaves no successor behind', async () => {
		const stale = mockJwt('user-1', ['buyer'], 900, at(NOW - 850));
		const refused = trader(
			fail({ kind: 'unauthorized', status: 401, code: 'invalid_refresh', message: 'no' })
		);
		await resumeSession(
			jar({ [SESSION_COOKIE]: stale, [REFRESH_COOKIE]: 'refresh-1' }),
			refused,
			NOW
		);
		const trade = trader(ok(pair()));
		await resumeSession(
			jar({ [SESSION_COOKIE]: stale, [REFRESH_COOKIE]: 'refresh-1' }),
			trade,
			NOW + 1
		);
		expect(trade).toHaveBeenCalledWith('refresh-1');
	});

	it('without a refresh token (ticketmesh before B11), ends with the access token', async () => {
		const cookies = jar({ [SESSION_COOKIE]: mockJwt('user-1', ['buyer'], 900, at(NOW - 900)) });
		const trade = trader(ok(pair()));
		expect(await resumeSession(cookies, trade, NOW)).toBeNull();
		expect(trade).not.toHaveBeenCalled();
		expect(cookies.values.size).toBe(0);
	});
});
