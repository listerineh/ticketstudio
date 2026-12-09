/**
 * The mocked notifier's WebSocket, for the browser in e2e and demos: the same route and
 * handshake as ticketmesh's (`/v1/notifications/ws?ticket=…`; a missing, used or lapsed ticket
 * is a plain 401 before the upgrade), then `ready` and the buyer's notifications as JSON.
 *
 * Slice (f): beside it, each event's public channel (C3, `/v1/notifications/events/{id}/ws`),
 * anonymous and read-only: `ready`, then every change to the event's seats and zones. The
 * per-IP caps ticketmesh's notifier will have (f3) are not mocked.
 */
import type { IncomingMessage } from 'node:http';
import { WebSocketServer } from 'ws';
import type { EventChannelMessage } from '#lib/api/schemas.js';
import { subscribeAvailability } from './availability-feed.js';
import { type NotifierMessage, redeemTicket, subscribe } from './notifier.js';

export const NOTIFIER_PATH = '/v1/notifications/ws';
/** An event's public channel; the id is a UUID. */
const EVENT_CHANNEL = /^\/v1\/notifications\/events\/([0-9a-f-]{36})\/ws$/;

export interface NotifierSocket {
	/** The port it listens on (useful when started on port 0). */
	port: number;
	close(): Promise<void>;
}

export function startNotifierSocket(port: number): Promise<NotifierSocket> {
	const buyers = new WeakMap<IncomingMessage, string>();
	const events = new WeakMap<IncomingMessage, string>();
	const server = new WebSocketServer({
		port,
		verifyClient: ({ req }, done) => {
			const url = new URL(req.url ?? '', 'http://notifier');
			const event = EVENT_CHANNEL.exec(url.pathname);
			if (event) {
				events.set(req, event[1]);
				return done(true);
			}
			if (url.pathname !== NOTIFIER_PATH) return done(false, 404, 'no such channel');
			const buyer = redeemTicket(url.searchParams.get('ticket'));
			if (!buyer) return done(false, 401, 'missing, expired or already used ticket');
			buyers.set(req, buyer);
			done(true);
		}
	});
	server.on('connection', (socket, req) => {
		const send = (message: NotifierMessage | EventChannelMessage) =>
			socket.send(JSON.stringify(message));
		const eventId = events.get(req);
		const stop = eventId
			? subscribeAvailability(eventId, (availability) =>
					send({ type: 'availability', availability })
				)
			: subscribe(buyers.get(req) ?? '', send);
		socket.on('close', stop);
		send({ type: 'ready' });
	});
	return new Promise((resolve, reject) => {
		server.once('error', reject);
		server.once('listening', () => {
			const address = server.address();
			resolve({
				port: typeof address === 'object' && address ? address.port : port,
				close: () =>
					new Promise((done) => {
						for (const client of server.clients) client.terminate();
						server.close(() => done());
					})
			});
		});
	});
}
