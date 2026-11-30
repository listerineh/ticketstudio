import { createHash } from 'node:crypto';

/**
 * The Idempotency-Key of a hold, derived instead of random: the same buyer asking for the same
 * seats of the same event (in any order) at the same attempt gets the same key, so a double
 * tap, a retry after a timeout or a resubmitted form replays one hold instead of making two.
 * Another pick is another key, so a key is never reused for a different request (inventory
 * answers 422 to that). `attempt` moves on after a release, so the same seats can be held
 * again later. Works without JavaScript: the form only carries the seats and the attempt.
 */
export function holdKey(
	buyerId: string,
	eventId: string,
	seats: readonly string[],
	attempt: number
) {
	const input = [buyerId, eventId, [...seats].sort().join(','), String(attempt)].join('|');
	return `hold-${createHash('sha256').update(input).digest('base64url').slice(0, 32)}`;
}

/** Reads the form's attempt leniently: a small non-negative integer, else 0. */
export function parseAttempt(value: FormDataEntryValue | null): number {
	const n = Number(value);
	return Number.isInteger(n) && n >= 0 && n < 1000 ? n : 0;
}
