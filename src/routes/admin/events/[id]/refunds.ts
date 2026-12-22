// A cancelled event's refunds as its page follows them (C23, F6 c5); type-free of zod, for the browser.
/** Its paid orders, those already refunded included, and how many are refunded. */
export type RefundCounts = { orders: number; refunded: number };

export const REFUNDS_EVERY_MS = 2000;

/**
 * A payment that was on its way when the event was cancelled is found, and refunded, a little
 * later. So the page of an event cancelled this recently keeps reading for a while even with
 * nothing left to refund.
 */
export const RECENT_MS = 30_000;

/** Nothing left to refund, as far as orders knows. */
export const allRefunded = (counts: RefundCounts | null) =>
	counts !== null && counts.refunded >= counts.orders;

/** Where the page reads the counts again. */
export const refundsPath = (id: string) => `/admin/events/${id}/refunds`;
