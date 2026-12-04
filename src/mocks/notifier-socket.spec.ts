import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { issueTicket, publish, resetNotifier } from './notifier.js';
import { NOTIFIER_PATH, type NotifierSocket, startNotifierSocket } from './notifier-socket.js';
import { sample } from './fixtures.js';

let socket: NotifierSocket;
beforeAll(async () => {
	socket = await startNotifierSocket(0);
});
afterEach(() => resetNotifier());
afterAll(() => socket.close());

const url = (ticket: string) =>
	`ws://127.0.0.1:${socket.port}${NOTIFIER_PATH}?ticket=${encodeURIComponent(ticket)}`;

/** Opens a socket and collects what it hears; resolves once it has `count` messages. */
function listen(ticket: string, count: number): Promise<unknown[]> {
	return new Promise((resolve, reject) => {
		const heard: unknown[] = [];
		const ws = new WebSocket(url(ticket));
		ws.onmessage = (e) => {
			heard.push(JSON.parse(String(e.data)));
			if (heard.length === 1) publish('buyer-1', sample.notification);
			if (heard.length === count) {
				ws.close();
				resolve(heard);
			}
		};
		ws.onerror = () => reject(new Error('refused'));
	});
}

describe('the mocked notifier socket', () => {
	it('says ready, then the buyer’s notifications', async () => {
		const { ticket } = issueTicket('buyer-1');
		expect(await listen(ticket, 2)).toEqual([
			{ type: 'ready' },
			{ type: 'notification', notification: sample.notification }
		]);
	});

	it('refuses a ticket used once already, and one never issued', async () => {
		const { ticket } = issueTicket('buyer-1');
		await listen(ticket, 2);
		await expect(listen(ticket, 1)).rejects.toThrow('refused');
		await expect(listen('made-up', 1)).rejects.toThrow('refused');
	});
});
