/**
 * The mocked notifier's WebSocket, for the browser in e2e and demos: the same route and
 * handshake as ticketmesh's (`/v1/notifications/ws?ticket=…`; a missing, used or lapsed ticket
 * is a plain 401 before the upgrade), then `ready` and the buyer's notifications as JSON.
 */
import type { IncomingMessage } from 'node:http';
import { WebSocketServer } from 'ws';
import { type NotifierMessage, redeemTicket, subscribe } from './notifier.js';

export const NOTIFIER_PATH = '/v1/notifications/ws';
/** Where the mocked app serves it: beside the preview server (4173). */
export const MOCK_NOTIFIER_PORT = 4175;

export interface NotifierSocket {
	/** The port it listens on (useful when started on port 0). */
	port: number;
	close(): Promise<void>;
}

export function startNotifierSocket(port: number): Promise<NotifierSocket> {
	const buyers = new WeakMap<IncomingMessage, string>();
	const server = new WebSocketServer({
		port,
		path: NOTIFIER_PATH,
		verifyClient: ({ req }, done) => {
			const ticket = new URL(req.url ?? '', 'http://notifier').searchParams.get('ticket');
			const buyer = redeemTicket(ticket);
			if (!buyer) return done(false, 401, 'missing, expired or already used ticket');
			buyers.set(req, buyer);
			done(true);
		}
	});
	server.on('connection', (socket, req) => {
		const send = (message: NotifierMessage) => socket.send(JSON.stringify(message));
		const stop = subscribe(buyers.get(req) ?? '', send);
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
