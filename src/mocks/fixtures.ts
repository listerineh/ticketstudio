/**
 * Sample data for the mocked gateway. Every value goes through the same schema the BFF parses
 * with, so a fixture that drifts from the contract fails at import, not in a page.
 * All of it is labelled sample: no real venue, artist or price.
 */
import {
	AccessToken,
	Business,
	CatalogEvent,
	Hold,
	Notification,
	Order,
	Registered,
	SeatSummary,
	WsTicket
} from '#lib/api/schemas.js';

export const BUYER_ID = 'b0000000-0000-4000-8000-000000000001';
export const EVENT_ID = 'e0000000-0000-4000-8000-000000000001';
export const HOLD_ID = 'f0000000-0000-4000-8000-000000000001';
export const ORDER_ID = 'a0000000-0000-4000-8000-000000000001';

/** An unsigned JWT with the claims identity puts in a real one. The BFF never verifies it. */
export function mockJwt(
	sub: string,
	roles: string[],
	ttlSeconds = 900,
	now = Date.now(),
	extra: { business_id?: string; email?: string } = {}
) {
	const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const iat = Math.floor(now / 1000);
	const claims = { sub, roles, iat, exp: iat + ttlSeconds, iss: 'mock', ...extra };
	return `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.mock`;
}

export const ORGANIZER_ID = 'b0000000-0000-4000-8000-000000000002';
export const ADMIN_ID = 'b0000000-0000-4000-8000-000000000003';
export const BUSINESS_ID = 'c0000000-0000-4000-8000-000000000001';
/** A second sample business with no events yet: the Studio's empty state, and "not mine". */
export const QUIET_BUSINESS_ID = 'c0000000-0000-4000-8000-000000000002';
export const QUIET_MEMBER_ID = 'o0000000-0000-4000-8000-000000000002';
/** A third sample business for the event wizard's e2e, so its drafts stay off the others' lists. */
export const WORKSHOP_BUSINESS_ID = 'c0000000-0000-4000-8000-000000000003';
export const WORKSHOP_MEMBER_ID = 'o0000000-0000-4000-8000-000000000003';
/** A fourth, with no events, for the 3-minute walkthrough's first-time business (F3 e4). */
export const DEBUT_BUSINESS_ID = 'c0000000-0000-4000-8000-000000000004';
export const DEBUT_MEMBER_ID = 'o0000000-0000-4000-8000-000000000004';

export const sample = {
	credentials: { email: 'buyer@sample.test', password: 'sample-password-1' },
	organizer: { email: 'organizer@sample.test', password: 'sample-password-1' },

	registered: Registered.parse({ id: BUYER_ID, email: 'buyer@sample.test', roles: ['buyer'] }),

	token: AccessToken.parse({
		access_token: 'sample.jwt.token',
		token_type: 'Bearer',
		expires_in: 900,
		refresh_token: 'sample-refresh-token',
		refresh_expires_in: 2_592_000
	}),

	business: Business.parse({
		id: BUSINESS_ID,
		name: 'Sample productions (sample data)',
		member: { id: ORGANIZER_ID, email: 'organizer@sample.test' }
	}),

	event: CatalogEvent.parse({
		id: EVENT_ID,
		slug: 'sample-night',
		name: 'Sample night (sample data)',
		venue: { name: 'Sample hall', city: 'Quito', coordinates: { lat: -0.21289, lng: -78.49428 } },
		startsAt: '2027-02-12T21:00:00-05:00',
		currency: 'USD',
		seatMap: {
			sections: [
				{
					id: 'floor',
					name: 'Floor',
					priceCents: 2500,
					rows: [
						{ label: 'A', seats: 10 },
						{ label: 'B', seats: 10 }
					]
				}
			]
		},
		status: 'published',
		capacity: 20,
		createdBy: 'o0000000-0000-4000-8000-000000000001',
		createdAt: '2026-11-01T12:00:00Z',
		updatedAt: '2026-11-02T12:00:00Z'
	}),

	seats: SeatSummary.parse({
		eventId: EVENT_ID,
		capacity: 20,
		total: 20,
		available: 18,
		held: 2,
		sold: 0,
		sections: [{ section: 'floor', total: 20, available: 18, held: 2, sold: 0 }]
	}),

	hold: Hold.parse({
		holdId: HOLD_ID,
		eventId: EVENT_ID,
		seatIds: ['floor-A-1', 'floor-A-2'],
		status: 'held',
		expiresAt: '2026-11-30T12:10:00Z',
		seats: [
			{ seatId: 'floor-A-1', priceCents: 2500 },
			{ seatId: 'floor-A-2', priceCents: 2500 }
		],
		currency: 'USD',
		totalCents: 5000
	}),

	order: Order.parse({
		orderId: ORDER_ID,
		status: 'awaiting_payment',
		eventId: EVENT_ID,
		seatIds: ['floor-A-1', 'floor-A-2'],
		holdId: HOLD_ID,
		totalCents: 5000,
		currency: 'USD',
		holdExpiresAt: '2026-11-30T12:10:00Z',
		rejectionReason: null,
		unavailableSeats: null,
		paymentId: null,
		cancellationReason: null,
		createdAt: '2026-11-30T12:00:00Z'
	}),

	notification: Notification.parse({
		id: 'c0000000-0000-4000-8000-000000000001',
		orderId: ORDER_ID,
		kind: 'paid',
		at: '2026-11-30T12:01:00Z',
		eventId: EVENT_ID,
		seatIds: ['floor-A-1', 'floor-A-2'],
		totalCents: 5000,
		currency: 'USD',
		paymentId: 'd0000000-0000-4000-8000-000000000001'
	}),

	wsTicket: WsTicket.parse({ ticket: 'sample-ticket', expiresInMs: 30000 })
};
