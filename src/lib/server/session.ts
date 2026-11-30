/**
 * The BFF session: the ticketmesh access token lives in an httpOnly cookie the browser can
 * never read, and expires with the token. The claims are decoded here for the UI only (who is
 * signed in, which areas to show); the sidecars still verify every request's signature.
 */
import type { Cookies } from '@sveltejs/kit';
import { z } from 'zod';
import { Role } from '#lib/api/schemas.js';

export const SESSION_COOKIE = 'ts_session';

const Claims = z.object({
	sub: z.string().min(1),
	exp: z.number().int(),
	roles: z.array(z.string()).default([])
});

export interface Session {
	token: string;
	userId: string;
	roles: Role[];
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
	return { token, userId: claims.data.sub, roles, expiresAt: claims.data.exp };
}

/** Stores the token. The cookie dies when the token does, whichever comes first. */
export function startSession(
	cookies: Cookies,
	token: string,
	expiresIn: number,
	nowSeconds: number
) {
	const session = decodeSession(token, nowSeconds);
	const maxAge = Math.max(0, Math.min(expiresIn, (session?.expiresAt ?? nowSeconds) - nowSeconds));
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge
	});
	return session;
}

export function endSession(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/', httpOnly: true, secure: true, sameSite: 'lax' });
}

/** Areas a role opens. Until ticketmesh B11, the seeded organizer stands in for a business. */
export const canUseStudio = (roles: readonly Role[]) =>
	roles.some((r) => r === 'organizer' || r === 'business' || r === 'admin');
