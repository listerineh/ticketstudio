import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AvailabilityDelta } from '#lib/api/schemas.js';
import type { SocketLike } from '#lib/orders/follow.js';
import { followAvailability, readMessage } from './follow-availability.js';

const EVENT = 'e0000000-0000-4000-8000-000000000001';
const URL_ = 'ws://x/v1/notifications/events/e0000000-0000-4000-8000-000000000001/ws';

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

const delta = (seq: number, seat = `platea-A-${seq}`): AvailabilityDelta => ({
	eventId: EVENT,
	seq,
	seats: { [seat]: 'held' },
	zones: {}
});
const change = (seq: number) => ({ type: 'availability', availability: delta(seq) });

/** A poll like poll.ts, without visibility: the task every 5 s until stopped. */
function fakePoll() {
	const poll = vi.fn((task: () => Promise<void>) => {
		const timer = setInterval(() => void task(), 5000);
		return () => clearInterval(timer);
	});
	return poll;
}

/** C2 reads that answer each `seq` in turn; the last one repeats. */
function reads(...seqs: (number | null)[]) {
	let i = 0;
	return vi.fn(async () => seqs[Math.min(i++, seqs.length - 1)]);
}

function setup(read: ReturnType<typeof reads>, url: string | null = URL_) {
	const sockets: ReturnType<typeof fakeSocket>[] = [];
	const open = vi.fn(() => {
		const s = fakeSocket();
		sockets.push(s);
		return s.socket;
	});
	const apply = vi.fn();
	const poll = fakePoll();
	const log = vi.fn();
	const stop = followAvailability({ eventId: EVENT, url, open, read, apply, poll, log });
	return { sockets, open, apply, poll, log, stop, read };
}

describe('followAvailability', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('reads C2 once the channel listens, then applies changes in order, no polling', async () => {
		const f = setup(reads(4, 4));
		await vi.advanceTimersByTimeAsync(0);
		const { send } = f.sockets[0];
		send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		expect(f.read).toHaveBeenCalledTimes(2); // at start, then once it listens

		send(change(5));
		send(change(6));
		expect(f.apply.mock.calls.map(([d]) => d.seq)).toEqual([5, 6]);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(f.read).toHaveBeenCalledTimes(2);
		f.stop();
	});

	it('applies changes that arrive during the read only if they come after it', async () => {
		let answer: (seq: number) => void = () => {};
		const read = vi.fn(
			() =>
				new Promise<number | null>((resolve) => {
					answer = resolve;
				})
		);
		const f = setup(read);
		answer(1); // the read at start
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send({ type: 'ready' });
		f.sockets[0].send(change(3));
		f.sockets[0].send(change(5)); // out of order on purpose
		f.sockets[0].send(change(4));
		answer(3); // the state already includes 3
		await vi.advanceTimersByTimeAsync(0);
		expect(f.apply.mock.calls.map(([d]) => d.seq)).toEqual([4, 5]);
		f.stop();
	});

	it('puts changes that arrive out of order back in order, without reading C2', async () => {
		const f = setup(reads(2));
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send(change(5));
		f.sockets[0].send(change(3));
		expect(f.apply.mock.calls.map(([d]) => d.seq)).toEqual([3]);
		await vi.advanceTimersByTimeAsync(400);
		f.sockets[0].send(change(4));
		expect(f.apply.mock.calls.map(([d]) => d.seq)).toEqual([3, 4, 5]);
		await vi.advanceTimersByTimeAsync(5000);
		expect(f.read).toHaveBeenCalledTimes(2);
		f.stop();
	});

	it('ignores a change it already has, and reads C2 once when a gap stays 500 ms', async () => {
		const f = setup(reads(2, 2, 9));
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send(change(2));
		expect(f.apply).not.toHaveBeenCalled();
		f.sockets[0].send(change(5)); // 3 and 4 lost
		f.sockets[0].send(change(6));
		await vi.advanceTimersByTimeAsync(499);
		expect(f.read).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(1);
		expect(f.read).toHaveBeenCalledTimes(3);
		expect(f.log).toHaveBeenCalledWith(expect.stringContaining('missed a change after 2'));
		f.sockets[0].send(change(10));
		expect(f.apply.mock.calls.map(([d]) => d.seq)).toEqual([10]);
		// 5 and 6 are in the state read at 9: dropped, so no read after another.
		await vi.advanceTimersByTimeAsync(5000);
		expect(f.read).toHaveBeenCalledTimes(3);
		f.stop();
	});

	it('polls every 5 s when the socket closes, and stops once a new one listens', async () => {
		const f = setup(reads(1));
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		expect(f.read).toHaveBeenCalledTimes(2);

		f.sockets[0].socket.onclose?.({});
		expect(f.sockets[0].socket.closed).toBe(true);
		await vi.advanceTimersByTimeAsync(1000); // the first pause, then a new socket
		expect(f.open).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(f.read).toHaveBeenCalledTimes(4); // two polls

		f.sockets[1].send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		const after = f.read.mock.calls.length;
		await vi.advanceTimersByTimeAsync(20_000);
		expect(f.read).toHaveBeenCalledTimes(after);
		f.stop();
	});

	it('waits longer before each new socket while they keep failing', async () => {
		const f = setup(reads(1));
		await vi.advanceTimersByTimeAsync(0);
		for (const pause of [1000, 2000, 5000]) {
			f.sockets.at(-1)!.socket.onerror?.({});
			f.sockets.at(-1)!.socket.onclose?.({}); // both fire; one drop
			const opened = f.open.mock.calls.length;
			await vi.advanceTimersByTimeAsync(pause - 1);
			expect(f.open).toHaveBeenCalledTimes(opened);
			await vi.advanceTimersByTimeAsync(1);
			expect(f.open).toHaveBeenCalledTimes(opened + 1);
		}
		f.stop();
	});

	it('starts the pauses over once a socket listened', async () => {
		const f = setup(reads(1));
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].socket.onclose?.({});
		await vi.advanceTimersByTimeAsync(1000);
		f.sockets[1].socket.onclose?.({});
		await vi.advanceTimersByTimeAsync(2000);
		f.sockets[2].send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[2].socket.onclose?.({});
		await vi.advanceTimersByTimeAsync(1000); // 1 s again, not 5 s
		expect(f.open).toHaveBeenCalledTimes(4);
		f.stop();
	});

	it('polls without a channel, and while C2 has no seq', async () => {
		const none = setup(reads(1), null);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(none.open).not.toHaveBeenCalled();
		expect(none.read).toHaveBeenCalledTimes(3);
		none.stop();

		const old = setup(reads(null));
		await vi.advanceTimersByTimeAsync(0);
		old.sockets[0].send({ type: 'ready' });
		old.sockets[0].send(change(1));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(old.apply).not.toHaveBeenCalled();
		expect(old.read).toHaveBeenCalledTimes(4);
		old.stop();
	});

	it('ignores and logs a message it does not know, and another event’s changes', async () => {
		const f = setup(reads(1));
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].send({ type: 'ready' });
		await vi.advanceTimersByTimeAsync(0);
		f.sockets[0].socket.onmessage?.({ data: 'not json' });
		f.sockets[0].send({ type: 'availability', availability: { ...delta(2), seq: 0 } });
		f.sockets[0].send({
			type: 'availability',
			availability: { ...delta(2), seats: { 'platea-A-1': 'gone' } }
		});
		f.sockets[0].send({
			type: 'availability',
			availability: { ...delta(2), eventId: 'e0000000-0000-4000-8000-000000000002' }
		});
		expect(f.apply).not.toHaveBeenCalled();
		expect(f.log).toHaveBeenCalledTimes(3);
		f.stop();
	});

	it('stops: the socket closes and nothing reads or reconnects after', async () => {
		const f = setup(reads(1));
		await vi.advanceTimersByTimeAsync(0);
		f.stop();
		expect(f.sockets[0].socket.closed).toBe(true);
		const calls = f.read.mock.calls.length;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(f.read).toHaveBeenCalledTimes(calls);
		expect(f.open).toHaveBeenCalledTimes(1);
	});
});

describe('readMessage', () => {
	it('reads ready and a well-formed change, and nothing else', () => {
		expect(readMessage(JSON.stringify({ type: 'ready' }))).toBe('ready');
		expect(readMessage(JSON.stringify(change(1)))).toEqual(delta(1));
		const zones = { ...delta(1), seats: {}, zones: { pista: { available: 3 } } };
		expect(readMessage(JSON.stringify({ type: 'availability', availability: zones }))).toEqual(
			zones
		);
		for (const bad of [
			{ type: 'availability', availability: { ...zones, zones: { pista: { available: -1 } } } },
			{ type: 'availability', availability: { ...delta(1), seq: 1.5 } },
			{ type: 'availability' },
			{ type: 'notification' },
			[]
		])
			expect(readMessage(JSON.stringify(bad))).toBeNull();
		expect(readMessage(new ArrayBuffer(2))).toBeNull();
	});
});
