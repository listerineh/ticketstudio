/**
 * The way to the provider's payment page and back (C27, F7 slice a). The link ticketmesh gives an
 * order lets anyone holding it pay, so it is followed only to the one origin we expect, and it
 * is never logged. Pure, so the server tests pin each case; `payments-instance.ts` has the setting.
 */
import type { Result } from '#lib/api/result.js';
import type { Order } from '#lib/api/schemas.js';

/** How long Pay waits for the link before it shows the order instead (decision 10). */
export const LINK_WAIT_MS = 3000;
export const LINK_EVERY_MS = 100;

/** An origin as a setting gives it: `https://checkout.example`, with no path. */
export function parseOrigin(name: string, value: string): string {
	const url = URL.canParse(value) ? new URL(value) : null;
	if (!url || !/^https?:$/.test(url.protocol) || url.origin !== value.replace(/\/$/, ''))
		throw new Error(`${name} must be an origin like https://checkout.example, got ${value}`);
	return url.origin;
}

/** The order's link, only when it goes to the provider's own origin. */
export function followable(order: Order, origin: string): string | null {
	const link = order.payment?.url;
	if (!link) return null;
	if (URL.canParse(link) && new URL(link).origin === origin) return link;
	// Never the link itself: whoever reads the log could pay with it.
	console.error(`order ${order.orderId}: its payment link is not on ${origin}, not followed`);
	return null;
}

/** Where the provider sends the buyer back: the order's page, `{orderId}` left for ticketmesh. */
export const returnUrl = (origin: string, ordersPath: string) => `${origin}${ordersPath}/{orderId}`;

/**
 * Waits for the link of an order just placed: `payments` answers a moment after the order. Null
 * when it does not come in time, the order moved on, or its link goes somewhere else: the order's
 * page then takes over.
 */
export async function waitForLink(
	placed: Order,
	read: () => Promise<Result<Order>>,
	origin: string,
	clock = { now: Date.now, sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) }
): Promise<string | null> {
	const until = clock.now() + LINK_WAIT_MS;
	let order = placed;
	while (order.status === 'awaiting_payment' || order.status === 'pending') {
		if (order.payment) return followable(order, origin);
		if (clock.now() >= until) return null;
		await clock.sleep(LINK_EVERY_MS);
		const again = await read();
		if (again.ok) order = again.value;
		else if (again.error.kind === 'unauthorized') return null;
	}
	return null;
}

/** The one page whose form leaves for the provider (decision 9): its CSP lets it. */
export const paysThere = (routeId: string | null) => routeId === '/checkout/[holdId]';
