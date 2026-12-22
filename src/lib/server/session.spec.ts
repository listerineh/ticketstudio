import type { Cookies } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { mockJwt } from '../../mocks/fixtures.js';
import {
	ACCOUNT_COOKIE,
	REFRESH_COOKIE,
	SESSION_COOKIE,
	canUseStudio,
	decodeSession,
	endSession,
	homeFor,
	readAccount,
	startSession
} from './session.js';

const NOW = 1_800_000_000;
const at = (seconds: number) => seconds * 1000;

const tokens = (access_token: string, expires_in: number) =>
	({ access_token, token_type: 'Bearer', expires_in }) as const;

const fakeCookies = () =>
	({ set: vi.fn(), delete: vi.fn() }) as unknown as Cookies & {
		set: ReturnType<typeof vi.fn>;
		delete: ReturnType<typeof vi.fn>;
	};

describe('decodeSession', () => {
	it('reads the subject, roles and expiry', () => {
		const token = mockJwt('user-1', ['buyer', 'admin'], 900, at(NOW));
		expect(decodeSession(token, NOW)).toEqual({
			token,
			userId: 'user-1',
			roles: ['buyer', 'admin'],
			expiresAt: NOW + 900
		});
	});

	it('drops roles it does not know, such as the retired organizer, and keeps the rest', () => {
		const token = mockJwt('user-1', ['buyer', 'organizer'], 900, at(NOW));
		expect(decodeSession(token, NOW)?.roles).toEqual(['buyer']);
	});

	it('reads the business of a business member', () => {
		const token = mockJwt('user-1', ['business'], 900, at(NOW), { business_id: 'biz-1' });
		expect(decodeSession(token, NOW)?.businessId).toBe('biz-1');
	});

	it('drops roles the app does not know', () => {
		const token = mockJwt('user-1', ['buyer', 'superuser'], 900, at(NOW));
		expect(decodeSession(token, NOW)?.roles).toEqual(['buyer']);
	});

	it.each([
		['no cookie', undefined],
		['not a JWT', 'abc'],
		['garbage payload', 'a.%%%.c'],
		['payload without a subject', `a.${Buffer.from('{"exp":9999999999}').toString('base64url')}.c`]
	])('is signed out with %s', (_, token) => {
		expect(decodeSession(token, NOW)).toBeNull();
	});

	it('is signed out once the token expired', () => {
		const token = mockJwt('user-1', ['buyer'], 900, at(NOW));
		expect(decodeSession(token, NOW + 899)).not.toBeNull();
		expect(decodeSession(token, NOW + 900)).toBeNull();
	});
});

describe('startSession / endSession', () => {
	it('stores the token httpOnly, Secure, SameSite=Lax, for as long as it lives', () => {
		const cookies = fakeCookies();
		startSession(cookies, tokens(mockJwt('user-1', ['buyer'], 900, at(NOW)), 900), NOW);
		expect(cookies.set).toHaveBeenCalledWith(SESSION_COOKIE, expect.any(String), {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: 900
		});
	});

	it('never outlives the token, whatever expires_in says', () => {
		const cookies = fakeCookies();
		startSession(cookies, tokens(mockJwt('user-1', ['buyer'], 60, at(NOW)), 900), NOW);
		expect(cookies.set.mock.calls[0][2].maxAge).toBe(60);
	});

	it('keeps the refresh token in its own httpOnly cookie, for as long as it lives', () => {
		const cookies = fakeCookies();
		startSession(
			cookies,
			{
				...tokens(mockJwt('user-1', ['buyer'], 900, at(NOW)), 900),
				refresh_token: 'refresh-1',
				refresh_expires_in: 3600
			},
			NOW
		);
		expect(cookies.set).toHaveBeenCalledWith(REFRESH_COOKIE, 'refresh-1', {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: 3600
		});
	});

	// Desktop pass a4 (P2): the bar shows who is signed in. ticketmesh's token carries no email,
	// so the BFF keeps the one typed at login or registration, as long as the session can last.
	it('keeps the email typed at login in its own httpOnly cookie, as long as the refresh token', () => {
		const cookies = fakeCookies();
		startSession(
			cookies,
			{
				...tokens(mockJwt('user-1', ['buyer'], 900, at(NOW)), 900),
				refresh_token: 'refresh-1',
				refresh_expires_in: 3600
			},
			NOW,
			'ana@sample.test'
		);
		expect(cookies.set).toHaveBeenCalledWith(ACCOUNT_COOKIE, 'ana@sample.test', {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: 3600
		});
	});

	it('leaves the email alone when a refresh starts the session again without one', () => {
		const cookies = fakeCookies();
		startSession(cookies, tokens(mockJwt('user-1', ['buyer'], 900, at(NOW)), 900), NOW);
		expect(cookies.set.mock.calls.map((c) => c[0])).not.toContain(ACCOUNT_COOKIE);
	});

	it('reads back only something shaped like an email', () => {
		const jar = (value?: string) => ({ get: () => value }) as unknown as Cookies;
		expect(readAccount(jar('ana@sample.test'))).toBe('ana@sample.test');
		expect(readAccount(jar(undefined))).toBeUndefined();
		expect(readAccount(jar('not an email'))).toBeUndefined();
		expect(readAccount(jar(`${'a'.repeat(250)}@b.test`))).toBeUndefined();
	});

	it('deletes all three cookies on logout', () => {
		const cookies = fakeCookies();
		endSession(cookies);
		for (const name of [SESSION_COOKIE, REFRESH_COOKIE, ACCOUNT_COOKIE])
			expect(cookies.delete).toHaveBeenCalledWith(name, expect.objectContaining({ path: '/' }));
	});
});

describe('canUseStudio', () => {
	it('opens the studio to business members only (F6 b, decision 8)', () => {
		expect(canUseStudio(['buyer'])).toBe(false);
		expect(canUseStudio(['business'])).toBe(true);
		expect(canUseStudio(['admin'])).toBe(false);
		expect(canUseStudio(['admin', 'business'])).toBe(true);
	});
});

describe('when the gateway rejects the token', () => {
	it('ends the session and sends the visitor to log in, back to this page', async () => {
		const { sessionRejected } = await import('./session.js');
		const cookies = fakeCookies();
		let thrown: unknown;
		try {
			sessionRejected(cookies, '/es/auth/login', '/es/studio?tab=sales');
		} catch (e) {
			thrown = e;
		}
		expect(cookies.delete).toHaveBeenCalledWith(SESSION_COOKIE, expect.anything());
		expect(thrown).toMatchObject({
			status: 303,
			location: '/es/auth/login?next=%2Fes%2Fstudio%3Ftab%3Dsales'
		});
	});
});

describe('homeFor', () => {
	it('sends each account where its work is: admins to the console, members to the Studio', () => {
		expect(homeFor(null)).toBe('/');
		expect(homeFor({ roles: ['buyer'] })).toBe('/');
		expect(homeFor({ roles: ['business'] })).toBe('/studio');
		expect(homeFor({ roles: ['admin'] })).toBe('/admin');
		// An admin who is also a member starts in the console; the sidebar links the Studio.
		expect(homeFor({ roles: ['business', 'admin'] })).toBe('/admin');
	});
});
