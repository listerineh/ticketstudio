import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type SocketLike, followOrder } from './follow.js';

const ORDER = 'o0000000-0000-4000-8000-000000000001';

function fakeSocket() {
	const socket: SocketLike & { closed: boolean } = {
		onmessage: null,
		onerror: null,
		onclose: null,
		closed: false,
		close() {
			socket.closed = true;
		}
	};
	const send = (message: unknown) => socket.onmessage?.({ data: JSON.stringify(message) });
	return { socket, send };
}

describe('followOrder', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('reads once the socket listens, and again on this order’s notification only', async () => {
		const { socket, send } = fakeSocket();
		const refresh = vi.fn();
		const open = vi.fn(() => socket);
		followOrder({
			orderId: ORDER,
			ticket: async () => 'ws://x/v1/notifications/ws?ticket=t',
			open,
			refresh
		});
		await vi.waitFor(() =>
			expect(open).toHaveBeenCalledWith('ws://x/v1/notifications/ws?ticket=t')
		);

		send({ type: 'ready' });
		expect(refresh).toHaveBeenCalledTimes(1);
		send({ type: 'notification', notification: { orderId: 'someone-else' } });
		expect(refresh).toHaveBeenCalledTimes(1);
		send({ type: 'notification', notification: { orderId: ORDER, kind: 'paid' } });
		expect(refresh).toHaveBeenCalledTimes(2);
		// No polling while the socket is up.
		await vi.advanceTimersByTimeAsync(10_000);
		expect(refresh).toHaveBeenCalledTimes(2);
	});

	it('ignores what is not a message it knows', async () => {
		const { socket } = fakeSocket();
		const refresh = vi.fn();
		followOrder({ orderId: ORDER, ticket: async () => 'ws://x', open: () => socket, refresh });
		await vi.waitFor(() => expect(socket.onmessage).not.toBeNull());
		socket.onmessage?.({ data: 'not json' });
		socket.onmessage?.({ data: JSON.stringify({ hello: 1 }) });
		socket.onmessage?.({ data: 42 });
		expect(refresh).not.toHaveBeenCalled();
	});

	it('polls every 3 s when there is no ticket', async () => {
		const refresh = vi.fn();
		const open = vi.fn();
		followOrder({ orderId: ORDER, ticket: async () => null, open, refresh });
		await vi.advanceTimersByTimeAsync(9_100);
		expect(open).not.toHaveBeenCalled();
		expect(refresh).toHaveBeenCalledTimes(3);
	});

	it('changes its pace without following again', async () => {
		const refresh = vi.fn();
		const ticket = vi.fn(async () => null);
		let pace = 30_000;
		followOrder({ orderId: ORDER, ticket, open: vi.fn(), refresh, pollMs: () => pace });
		await vi.advanceTimersByTimeAsync(29_000);
		expect(refresh).not.toHaveBeenCalled();
		pace = 3_000;
		await vi.advanceTimersByTimeAsync(7_100);
		expect(refresh).toHaveBeenCalledTimes(3);
		expect(ticket).toHaveBeenCalledTimes(1);
	});

	it('polls when the socket fails or closes, once, not twice', async () => {
		const { socket } = fakeSocket();
		const refresh = vi.fn();
		followOrder({ orderId: ORDER, ticket: async () => 'ws://x', open: () => socket, refresh });
		await vi.waitFor(() => expect(socket.onclose).not.toBeNull());
		socket.onerror?.({});
		socket.onclose?.({});
		await vi.advanceTimersByTimeAsync(3_100);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('when the ticket request throws, polls', async () => {
		const refresh = vi.fn();
		followOrder({
			orderId: ORDER,
			ticket: () => Promise.reject(new Error('offline')),
			open: vi.fn(),
			refresh
		});
		await vi.advanceTimersByTimeAsync(3_100);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('stopping closes the socket and stops polling, and a late ticket opens nothing', async () => {
		const { socket } = fakeSocket();
		const refresh = vi.fn();
		const stop = followOrder({
			orderId: ORDER,
			ticket: async () => 'ws://x',
			open: () => socket,
			refresh
		});
		await vi.waitFor(() => expect(socket.onclose).not.toBeNull());
		stop();
		expect(socket.closed).toBe(true);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(refresh).not.toHaveBeenCalled();

		let resolve: (url: string) => void = () => {};
		const open = vi.fn();
		const stopEarly = followOrder({
			orderId: ORDER,
			ticket: () => new Promise((r) => (resolve = r)),
			open,
			refresh
		});
		stopEarly();
		resolve('ws://x');
		await vi.advanceTimersByTimeAsync(10_000);
		expect(open).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	});
});
