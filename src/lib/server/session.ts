/**
 * The BFF session: the ticketmesh access token lives in an httpOnly cookie the browser can
 * never read, and expires with the token. From ticketmesh B11 (C9) a refresh token lives beside
 * it, in its own httpOnly cookie, and `refresh.ts` trades it for a new pair before the access
 * token runs out, so a session lasts as long as the refresh token does. The claims are decoded here for the UI only (who is
 * signed in, which areas to show); the sidecars still verify every request's signature.
 */
import { type Cookies, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { type AccessToken, Role } from '#lib/api/schemas.js';

export const SESSION_COOKIE = 'ts_session';
export const REFRESH_COOKIE = 'ts_refresh';
/**
 * The email typed at login or registration, for the top bar (desktop pass a4, P2): ticketmesh's
 * access token carries none. Display only, never an identity: the token says who is signed in.
 */
export const ACCOUNT_COOKIE = 'ts_account';

/** The access token is renewed when it has less than this left, in seconds. */
export const REFRESH_LEEWAY_SECONDS = 60;

const COOKIE = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const;

const Claims = z.object({
	sub: z.string().min(1),
	exp: z.number().int(),
	roles: z.array(z.string()).default([]),
	business_id: z.string().min(1).optional()
});

export interface Session {
	token: string;
	userId: string;
	roles: Role[];
	/** A business member's business (C8); absent for everyone else. */
	businessId?: string;
	/** Epoch seconds. */
	expiresAt: number;
}

/** Reads a JWT's payload without verifying it: never use the result for access decisions. */
export function decodeSession(token: string | undefined, nowSeconds: number): Session | null {
	if (!token) return null;
	const parts = token.split('.');
	if (parts.length !== 3) return null;
	let payload: unknown;
	try {
		payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
	} catch {
		return null;
	}
	const claims = Claims.safeParse(payload);
	if (!claims.success || claims.data.exp <= nowSeconds) return null;
	const roles = claims.data.roles.filter((r): r is Role => Role.safeParse(r).success);
	const session: Session = { token, userId: claims.data.sub, roles, expiresAt: claims.data.exp };
	if (claims.data.business_id) session.businessId = claims.data.business_id;
	return session;
}

/**
 * Stores what `POST /v1/auth/token` or `/refresh` answered. The access cookie dies when the
 * token does, whichever comes first; the refresh cookie lives as long as its token. `email`, at
 * login or registration, goes in the account cookie for as long as the session can last; a
 * refresh passes none and leaves it as it is.
 */
export function startSession(
	cookies: Cookies,
	tokens: AccessToken,
	nowSeconds: number,
	email?: string
) {
	const session = decodeSession(tokens.access_token, nowSeconds);
	const maxAge = Math.max(
		0,
		Math.min(tokens.expires_in, (session?.expiresAt ?? nowSeconds) - nowSeconds)
	);
	cookies.set(SESSION_COOKIE, tokens.access_token, { ...COOKIE, maxAge });
	if (tokens.refresh_token && tokens.refresh_expires_in)
		cookies.set(REFRESH_COOKIE, tokens.refresh_token, {
			...COOKIE,
			maxAge: tokens.refresh_expires_in
		});
	if (email)
		cookies.set(ACCOUNT_COOKIE, email, {
			...COOKIE,
			maxAge: tokens.refresh_expires_in ?? maxAge
		});
	return session;
}

export function endSession(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, COOKIE);
	cookies.delete(REFRESH_COOKIE, COOKIE);
	cookies.delete(ACCOUNT_COOKIE, COOKIE);
}

/** The account cookie's email, when it looks like one (it is shown, so it is checked). */
export function readAccount(cookies: Cookies): string | undefined {
	const email = cookies.get(ACCOUNT_COOKIE);
	return email && email.length <= 254 && z.email().safeParse(email).success ? email : undefined;
}

/** True when there is a refresh token and the access token is gone or about to go. */
export const needsRefresh = (session: Session | null, hasRefresh: boolean, nowSeconds: number) =>
	hasRefresh && (!session || session.expiresAt - nowSeconds < REFRESH_LEEWAY_SECONDS);

/**
 * The way back in: the login page, then this page. `loginPath` is the localized login path;
 * `here` the current path and query, which must stay on this site.
 */
export function loginRedirect(loginPath: string, here: string): string {
	return `${loginPath}?next=${encodeURIComponent(here)}`;
}

/**
 * For a load or action whose gateway call came back `unauthorized` (token revoked, signing key
 * rotated, clock skew): the session is over, so forget it and send the visitor to log in.
 */
export function sessionRejected(cookies: Cookies, loginPath: string, here: string): never {
	endSession(cookies);
	redirect(303, loginRedirect(loginPath, here));
}

/**
 * The Studio is for business members (C8) only: an admin without a business has no events of its
 * own there and works from the console (F6 slice b, decision 8). An admin who is also a member
 * gets in as the member.
 */
export const canUseStudio = (roles: readonly Role[]) => roles.includes('business');

/**
 * Where an account goes after logging in without a `next`: where its work is. An admin to the
 * console (F6, slice a decision 4), a business member to the Studio, everyone else home.
 */
export const homeFor = (session: { roles: readonly Role[] } | null) =>
	!session
		? '/'
		: session.roles.includes('admin')
			? '/admin'
			: canUseStudio(session.roles)
				? '/studio'
				: '/';
