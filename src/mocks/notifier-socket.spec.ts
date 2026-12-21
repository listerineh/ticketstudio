import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { issueTicket, publish, resetNotifier } from './notifier.js';
import { NOTIFIER_PATH, type NotifierSocket, startNotifierSocket } from './notifier-socket.js';
import { sample } from './fixtures.js';
import { publishAvailability, resetAvailabilityFeed } from './availability-feed.js';
import { availabilityFor, mixedEvent } from './venues.js';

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

	it('serves an event’s public channel without a ticket: ready, then each change', async () => {
		resetAvailabilityFeed();
		vi.useFakeTimers({ toFake: ['Date'] });
		const start = publishAvailability(mixedEvent, availabilityFor);
		const heard = await new Promise<unknown[]>((resolve, reject) => {
			const got: unknown[] = [];
			const ws = new WebSocket(
				`ws://127.0.0.1:${socket.port}/v1/notifications/events/${mixedEvent.id}/ws`
			);
			ws.onmessage = (e) => {
				got.push(JSON.parse(String(e.data)));
				if (got.length === 1) {
					// The simulated buyer moves a seat a second but skips seats that are not free
					// (venues.ts), so one second can leave the map as it was: step the clock until it
					// changes. A fixed second made this test wait out its 5 s now and then (CI at 68a2f6c).
					for (let step = 0; step < 100; step++) {
						vi.setSystemTime(Date.now() + 1000);
						if (publishAvailability(mixedEvent, availabilityFor).seq !== start.seq) break;
					}
				}
				if (got.length === 2) {
					ws.close();
					resolve(got);
				}
			};
			ws.onerror = () => reject(new Error('refused'));
		});
		vi.useRealTimers();
		expect(heard[0]).toEqual({ type: 'ready' });
		expect(heard[1]).toMatchObject({
			type: 'availability',
			availability: { eventId: mixedEvent.id, seq: (start.seq ?? 0) + 1 }
		});
	});

	it('refuses a path that is no channel', async () => {
		const ws = new WebSocket(`ws://127.0.0.1:${socket.port}/v1/notifications/events/x/ws`);
		await expect(
			new Promise((resolve, reject) => {
				ws.onopen = resolve;
				ws.onerror = () => reject(new Error('refused'));
			})
		).rejects.toThrow('refused');
	});
});
