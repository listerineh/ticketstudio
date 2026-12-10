/**
 * Keeps a session alive (C9): before a request is handled, an access token that is gone or has
 * under a minute left is traded for a new pair with the refresh token. Each refresh token is
 * spent once: requests that arrive together (a page and its data, two tabs on this server) share
 * one trade instead of racing to spend it, which ticketmesh would take for a stolen token.
 */
import type { Cookies } from '@sveltejs/kit';
import type { AccessToken } from '#lib/api/schemas.js';
import type { Result } from '#lib/api/result.js';
import {
	REFRESH_COOKIE,
	SESSION_COOKIE,
	type Session,
	decodeSession,
	endSession,
	needsRefresh,
	startSession
} from './session.js';

type Trade = (refreshToken: string) => Promise<Result<AccessToken>>;

/** Trades in progress, by refresh token. A finished one leaves at once. */
const trading = new Map<string, Promise<Result<AccessToken>>>();

function tradeOnce(refreshToken: string, trade: Trade): Promise<Result<AccessToken>> {
	let pending = trading.get(refreshToken);
	if (!pending) {
		pending = trade(refreshToken).finally(() => trading.delete(refreshToken));
		trading.set(refreshToken, pending);
	}
	return pending;
}

/**
 * The request's session, renewed when it must be. A refused refresh token ends the session; a
 * gateway that cannot answer keeps the access token while it lasts, so a short outage does not
 * log anyone out.
 */
export async function resumeSession(
	cookies: Cookies,
	trade: Trade,
	nowSeconds: number
): Promise<Session | null> {
	const raw = cookies.get(SESSION_COOKIE);
	const refreshToken = cookies.get(REFRESH_COOKIE);
	const session = decodeSession(raw, nowSeconds);
	if (!needsRefresh(session, Boolean(refreshToken), nowSeconds)) {
		if (raw && !session) endSession(cookies);
		return session;
	}
	const result = await tradeOnce(refreshToken!, trade);
	if (result.ok) {
		const renewed = startSession(cookies, result.value, nowSeconds);
		if (!renewed)
			console.warn('session: the refresh answered an access token that is already expired');
		return renewed;
	}
	// Why a session ended or could not be renewed, without the tokens: the request id finds it
	// in the gateway's logs.
	console.warn(
		`session: refresh ${result.error.kind} (${result.error.code ?? result.error.status}), request ${result.error.requestId}`
	);
	if (result.error.kind === 'unauthorized' || result.error.kind === 'invalid') {
		endSession(cookies);
		return null;
	}
	if (raw && !session) cookies.delete(SESSION_COOKIE, { path: '/' });
	return session;
}
