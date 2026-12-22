import type { EventCancellation, Order } from '#lib/api/schemas.js';

/**
 * Whether an order is off because its event was cancelled (C25, F6 c6), and the admin's reason.
 * The order says so once its refund is asked for; until then its event does, so a paid order
 * never reads "see you at the show" for a cancelled one. An order refunded for another cause (its
 * hold had lapsed) keeps its own words.
 */
export function calledOff(
	refund: Order['refund'],
	cancellation: EventCancellation | undefined
): { reason: string | null } | null {
	if (refund)
		return refund.cause === 'event_cancelled'
			? { reason: refund.message ?? cancellation?.reason ?? null }
			: null;
	return cancellation ? { reason: cancellation.reason } : null;
}
