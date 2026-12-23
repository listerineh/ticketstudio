import { type Discount, MIN_CHARGE_CENTS } from '#lib/api/schemas.js';

/**
 * The prices at which a code leaves ONE ticket too cheap for a card: above 0, which needs no
 * payment, and under the provider's smallest charge (F7 slice b, decision 7). Lowest first, each
 * once. The discount is ticketmesh's (`orders/pricing.py`): a fixed amount never takes a ticket
 * below 0, and a percentage is rounded to the nearest cent, half up.
 */
export function pricesLeftTooSmall(prices: number[], discount: Discount | null): number[] {
	if (!discount) return [];
	const left = (price: number) =>
		discount.kind === 'fixed'
			? Math.max(0, price - discount.amountCents)
			: price - Math.floor((price * discount.percent + 50) / 100);
	return [...new Set(prices)]
		.filter((price) => left(price) > 0 && left(price) < MIN_CHARGE_CENTS)
		.sort((a, b) => a - b);
}
