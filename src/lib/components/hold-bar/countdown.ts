/**
 * A hold's countdown, measured on the server's clock: the browser's clock may be minutes off,
 * and the hold lapses when the server says so. The page carries the server's time with the
 * hold; the difference to this browser's clock on arrival corrects every tick after it.
 */

/** The server's clock minus this browser's, from the server's time and when it arrived. */
export const clockOffset = (serverNow: number, receivedAt: number): number =>
	serverNow - receivedAt;

/** Milliseconds left on a hold, never below zero. */
export function remainingMs(expiresAt: string, offsetMs: number, now: number): number {
	return Math.max(0, Date.parse(expiresAt) - (now + offsetMs));
}

/** "9:41": minutes and seconds, rounded up so "0:00" means it has lapsed. */
export function formatRemaining(ms: number): string {
	const seconds = Math.ceil(Math.max(0, ms) / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The last minute: the bar says so once. */
export const LAST_MINUTE_MS = 60_000;
