/**
 * The notifier in the mocked gateway, with the semantics ticketmesh's has (app.ts, store.ts,
 * hub.ts): a signed-in buyer trades the session for a short-lived, single-use ticket; a socket
 * opened with it hears `ready`, then each of that buyer's order outcomes as it happens.
 * `notifier-socket.ts` serves these over a real WebSocket for the browser.
 */
import { randomBytes } from 'node:crypto';
import type { Notification, WsTicket } from '#lib/api/schemas.js';

export type NotifierMessage =
	{ type: 'ready' } | { type: 'notification'; notification: Notification };
type Listener = (message: NotifierMessage) => void;

const tickets = new Map<string, { buyerId: string; expiresAt: number }>();
const listeners = new Map<string, Set<Listener>>();
let ticketTtlMs = 30_000;

export function resetNotifier(options: { ticketTtlMs?: number } = {}) {
	tickets.clear();
	listeners.clear();
	ticketTtlMs = options.ticketTtlMs ?? 30_000;
}

export function issueTicket(buyerId: string): WsTicket {
	const ticket = randomBytes(24).toString('base64url');
	tickets.set(ticket, { buyerId, expiresAt: Date.now() + ticketTtlMs });
	return { ticket, expiresInMs: ticketTtlMs };
}

/** The buyer a ticket was issued to, once; a used, lapsed or unknown ticket is null. */
export function redeemTicket(ticket: string | null): string | null {
	if (!ticket) return null;
	const issued = tickets.get(ticket);
	tickets.delete(ticket);
	return issued && issued.expiresAt > Date.now() ? issued.buyerId : null;
}

/** Hears a buyer's messages until the returned function is called. */
export function subscribe(buyerId: string, listener: Listener): () => void {
	const mine = listeners.get(buyerId) ?? new Set<Listener>();
	mine.add(listener);
	listeners.set(buyerId, mine);
	return () => mine.delete(listener);
}

export function publish(buyerId: string, notification: Notification) {
	for (const listener of listeners.get(buyerId) ?? [])
		listener({ type: 'notification', notification });
}
