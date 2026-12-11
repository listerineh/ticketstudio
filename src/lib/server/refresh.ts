/**
 * Keeps a session alive (C9): before a request is handled, an access token that is gone or has
 * under a minute left is traded for a new pair with the refresh token. Each refresh token is
 * spent once: requests that arrive together (a page and its data, two tabs on this server) share
 * one trade instead of racing to spend it, which ticketmesh would take for a stolen token.
 *
 * A trade's answer can also be lost: the browser drops a response it no longer wants (a request
 * from a page it is leaving), so the rotated cookie never reaches it and it comes back with the
 * spent token, too late for ticketmesh's grace, which then revokes the session. So this server
 * remembers, for a short while, which token replaced each one it spent, and trades the newest
 * instead: that one the browser never received, and ticketmesh never saw spent.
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

/** How long a spent refresh token still leads to the one that replaced it. */
export const SUCCESSOR_SECONDS = 30;

/** Spent refresh token → the token its trade answered, and when. */
const successors = new Map<string, { next: string; at: number }>();

/** The newest token known to follow this one; forgets the links that are too old. */
function newest(refreshToken: string, nowSeconds: number): string {
	for (const [token, link] of successors) {
		if (nowSeconds - link.at > SUCCESSOR_SECONDS) successors.delete(token);
	}
	let token = refreshToken;
	for (let link = successors.get(token); link; link = successors.get(token)) token = link.next;
	return token;
}

function tradeOnce(
	refreshToken: string,
	trade: Trade,
	nowSeconds: number
): Promise<Result<AccessToken>> {
	let pending = trading.get(refreshToken);
	if (!pending) {
		pending = trade(refreshToken)
			.then((result) => {
				if (result.ok && result.value.refresh_token) {
					successors.set(refreshToken, { next: result.value.refresh_token, at: nowSeconds });
				}
				return result;
			})
			.finally(() => trading.delete(refreshToken));
		trading.set(refreshToken, pending);
	}
	return pending;
}

/** For tests: forget every trade. */
export function forgetTrades(): void {
	successors.clear();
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
	const result = await tradeOnce(newest(refreshToken!, nowSeconds), trade, nowSeconds);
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
