import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { blocksOf } from '#lib/api/layout.js';
import { OrderInProgress } from '#lib/api/schemas.js';
import { pickLabels } from '#lib/components/seat-map/pick-labels.js';
import { layoutBlocks } from '#lib/components/seat-map/seat-model.js';
import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
import {
	type CheckoutPrice,
	changedPrice,
	codeForEvent,
	holdPrice,
	orderBody,
	parseCode,
	parseExpected
} from '#lib/server/checkout-price.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { returnUrl, waitForLink } from '#lib/server/payment-link.js';
import { paymentsOrigin } from '#lib/server/payments-instance.js';
import { REFERRAL_COOKIE } from '#lib/server/referral-link.js';
import { orderKey, parseAttempt, parsePageNonce } from '#lib/server/hold-key.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * Why a hold cannot be paid here: gone (not this buyer's, or unknown), lapsed, paid, or its event
 * was cancelled.
 */
export type HoldGone = 'gone' | 'lapsed' | 'paid' | 'cancelled';

export type PayFailure =
	| 'gone'
	| 'lapsed'
	| 'paid'
	| 'in_progress'
	| 'busy'
	| 'unavailable'
	| 'price_changed'
	| 'too_small';

/**
 * Checkout (S6): the buyer's own hold, with the same countdown as the hold bar, and Pay,
 * which leaves for the provider's page (F7). The hooks send an anonymous visitor to log in and back here. Never cached: it is one
 * buyer's hold.
 */
export const load: PageServerLoad = async ({ params, locals, fetch, cookies, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	// The guard (hooks) already sent anyone else to log in.
	const session = locals.session;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const holdId = z.uuid().safeParse(params.holdId);
	if (!holdId.success) error(404, 'not_found');

	const gateway = gatewayFor(fetch);
	const hold = await gateway.getHold(session.token, holdId.data);
	if (!hold.ok) {
		if (hold.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		// Someone else's hold is a 404 too: the page says it is not there, never whose it is.
		if (hold.error.kind === 'not_found')
			return { gone: 'gone' as HoldGone, event: null, reason: null };
		error(503, 'unavailable');
	}
	const h = hold.value;

	const event = await gateway.getEvent(h.eventId);
	if (!event.ok) error(event.error.kind === 'not_found' ? 404 : 503, 'unavailable');
	const e = event.value;
	const layout = layoutBlocks(blocksOf(e.seatMap));
	const summary = {
		slug: e.slug,
		name: e.name,
		venue: e.venue,
		startsAt: e.startsAt
	};

	// Whatever became of the hold, the reason is the event's: nothing here can be paid (C23).
	if (e.cancellation)
		return { gone: 'cancelled' as HoldGone, event: summary, reason: e.cancellation.reason };

	if (h.status !== 'held') {
		// A released hold was let go on purpose: "not here", not "ran out".
		const gone: HoldGone =
			h.status === 'confirmed' ? 'paid' : h.status === 'expired' ? 'lapsed' : 'gone';
		return { gone, event: summary, reason: null };
	}

	// With a code a link left for this event, ticketmesh prices the order (C18, decision 1); a
	// quote that does not answer shows the hold's own price, and the order then says if it differs.
	const code = codeForEvent(cookies.get(REFERRAL_COOKIE), h.eventId);
	let price: CheckoutPrice = holdPrice(h);
	if (code) {
		const quote = await gateway.quoteOrder(session.token, { holdId: h.holdId, referralCode: code });
		if (quote.ok) price = quote.value;
		else if (quote.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
	}
	return {
		gone: null,
		reason: null,
		event: summary,
		hold: {
			holdId: h.holdId,
			expiresAt: h.expiresAt,
			serverNow: Date.now(),
			seats: pickLabels(layout, h.seatIds, h.zones),
			totalCents: h.totalCents,
			currency: h.currency
		},
		price,
		code,
		// Goes into the order's Idempotency-Key (hold-key.ts), like the hold's page nonce.
		payPage: crypto.randomUUID()
	};
};

const payFailure = (status: number, failure: PayFailure, attempt?: number, price?: CheckoutPrice) =>
	fail(status, { failure, attempt, price });

/**
 * Pays the hold (C5, C27): orders takes the hold as it is, no second hold, and the buyer goes on
 * to the provider's page. A plain form post, so it works without JavaScript; the derived
 * Idempotency-Key makes a double submit one order. The order's page is where every other road
 * leads: a free order, a link that is slow or not the provider's, an order already waiting.
 */
export const actions: Actions = {
	pay: async ({ request, params, locals, fetch, cookies, url }) => {
		const form = await request.formData();
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
		const holdId = z.uuid().safeParse(params.holdId);
		if (!holdId.success) error(404, 'not_found');
		// The total the page showed: the order must cost exactly that (F5 slice c, decision 2). A
		// total of 0 has nothing to pay.
		const expected = parseExpected(form.get('expected'));
		if (expected === null) return payFailure(400, 'unavailable');
		const code = parseCode(form.get('code'));
		const checkout = {
			returnUrl: returnUrl(url.origin, localizeHref('/orders')),
			locale: getLocale()
		};

		const { token, userId } = locals.session;
		const gateway = gatewayFor(fetch);
		const page = parsePageNonce(form.get('page'));
		const orderPage = (id: string) => localizeHref(`/orders/${id}`);
		let attempt = parseAttempt(form.get('attempt'));
		for (let tries = 0; tries < 3; tries++, attempt++) {
			const result = await gateway.placeOrder(
				token,
				orderBody(holdId.data, expected, checkout, code),
				orderKey(userId, holdId.data, expected > 0 ? 'hosted' : 'free', page, attempt)
			);
			if (result.ok) {
				const order = result.value;
				// A replay of an order that ended since, from this same page: a new attempt, so a new
				// order.
				if (['cancelled', 'expired', 'rejected'].includes(order.status)) continue;
				const link = await waitForLink(
					order,
					() => gateway.getOrder(token, order.orderId),
					paymentsOrigin
				);
				// SvelteKit checks the origin again: another site needs to be on its list.
				if (link) redirect(303, link, { external: [paymentsOrigin] });
				redirect(303, orderPage(order.orderId));
			}
			const e = result.error;
			if (e.kind === 'unauthorized')
				sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
			switch (e.code) {
				case 'hold_not_found':
				case 'not_found':
					return payFailure(404, 'gone');
				case 'hold_expired':
					return payFailure(409, 'lapsed');
				case 'hold_not_active':
					return payFailure(409, 'paid');
				case 'order_in_progress': {
					// The buyer's own order already waits for its payment: it has the way to go on.
					const paying = OrderInProgress.safeParse(e.details);
					if (paying.success) redirect(303, orderPage(paying.data.orderId));
					return payFailure(409, 'in_progress', attempt + 1);
				}
				case 'idempotency_key_reused':
					continue;
				case 'price_changed': {
					// The price moved under the page (a code turned off, its cap ran out, or no
					// answer from promotions): show the new one and let the buyer confirm it.
					const price = changedPrice(e);
					if (price) return payFailure(409, 'price_changed', attempt + 1, price);
					break;
				}
				case 'amount_too_small':
					return payFailure(422, 'too_small');
			}
			if (e.kind === 'rate_limited') return payFailure(429, 'busy');
			return payFailure(e.kind === 'unavailable' ? 503 : 400, 'unavailable');
		}
		return payFailure(503, 'unavailable');
	}
};
