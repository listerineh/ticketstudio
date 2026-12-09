/**
 * Keeps one event's seats and standing zones current from the notifier's public channel for
 * that event (C3, slice f), reading C2 only when it must:
 * - `ready`: the channel listens now, so C2 is read once; changes that arrive during the read
 *   wait, and those after the read's `seq` are applied when it answers.
 * - a change numbered last + 1 is applied; an older one is ignored (already in the state); a
 *   later one waits up to 500 ms for those before it, since changes committed one after the
 *   other can be published out of order (ticketmesh publishes after each commit, from any
 *   replica). Still missing then, one was lost, so C2 is read again.
 * - no channel, or it fails or closes: C2 every 5 s while the page is visible (`poll`), and a
 *   new socket after a pause (1, 2, 5, 10, then every 30 s); polling stops once it listens.
 * - a read that fails or carries no `seq` (ticketmesh before task f2) keeps polling.
 * Messages are checked by hand, not with zod: this ships in the seat picker's budget.
 */
import type { AvailabilityDelta, SeatState } from '#lib/api/schemas.js';
import type { SocketLike } from '#lib/orders/follow.js';

export interface FollowAvailabilityOptions {
	eventId: string;
	/** The event channel's URL; null when there is none, and polling does the work. */
	url: string | null;
	open: (url: string) => SocketLike;
	/** Reads C2 and shows it; resolves to its `seq`, or null when it failed or had none. */
	read: () => Promise<number | null>;
	/** Shows one change. */
	apply: (delta: AvailabilityDelta) => void;
	/** Runs `task` every 5 s while the page is visible (poll.ts); returns the stop. */
	poll: (task: () => Promise<void>) => () => void;
	/** Pauses before each new socket, in ms; the last repeats. */
	reconnectMs?: readonly number[];
	/** How long a later change waits for the ones before it. */
	reorderMs?: number;
	log?: (message: string) => void;
}

export const RECONNECT_MS = [1000, 2000, 5000, 10_000, 30_000] as const;
export const REORDER_MS = 500;

const STATES: readonly SeatState[] = ['available', 'held', 'sold'];

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** The change a channel message carries, `'ready'`, or null for anything else. */
export function readMessage(data: unknown): AvailabilityDelta | 'ready' | null {
	let message: unknown;
	try {
		message = typeof data === 'string' ? JSON.parse(data) : null;
	} catch {
		return null;
	}
	if (!isRecord(message)) return null;
	if (message.type === 'ready') return 'ready';
	const d = message.availability;
	if (message.type !== 'availability' || !isRecord(d)) return null;
	if (typeof d.eventId !== 'string' || !Number.isInteger(d.seq) || (d.seq as number) < 1)
		return null;
	if (!isRecord(d.seats) || !isRecord(d.zones)) return null;
	if (!Object.values(d.seats).every((s) => STATES.includes(s as SeatState))) return null;
	const zoneOk = (z: unknown) =>
		isRecord(z) && Number.isInteger(z.available) && (z.available as number) >= 0;
	if (!Object.values(d.zones).every(zoneOk)) return null;
	return d as AvailabilityDelta;
}

export function followAvailability(options: FollowAvailabilityOptions): () => void {
	const reconnectMs = options.reconnectMs ?? RECONNECT_MS;
	const reorderMs = options.reorderMs ?? REORDER_MS;
	const log = options.log ?? (() => {});
	let stopped = false;
	let socket: SocketLike | null = null;
	/** The open socket said `ready`: changes arrive on it. */
	let listening = false;
	let attempt = 0;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let stopPolling: (() => void) | null = null;
	/** The last change shown; null when unknown, and changes cannot be applied. */
	let seq: number | null = null;
	let reading: Promise<void> | null = null;
	let readAgain = false;
	/** Changes that arrived during a read: they wait for its `seq`. */
	let waiting: AvailabilityDelta[] = [];
	/** Changes after a gap, waiting for the ones before them. */
	const pending = new Map<number, AvailabilityDelta>();
	let gap: ReturnType<typeof setTimeout> | undefined;

	const polling = (on: boolean) => {
		if (on && !stopPolling && !stopped) stopPolling = options.poll(resync);
		if (!on && stopPolling) {
			stopPolling();
			stopPolling = null;
		}
	};

	/**
	 * Applies the waiting changes that follow on, in order, and drops those already shown.
	 * One still after a gap starts the wait for the ones before it; once it ends, C2.
	 */
	const drain = () => {
		if (seq === null) return pending.clear();
		for (let next = pending.get(seq + 1); next; next = pending.get(seq + 1)) {
			pending.delete(next.seq);
			options.apply(next);
			seq = next.seq;
		}
		for (const n of pending.keys()) if (n <= seq) pending.delete(n);
		if (!pending.size) {
			clearTimeout(gap);
			gap = undefined;
		} else if (!gap) {
			gap = setTimeout(() => {
				gap = undefined;
				log(`availability: missed a change after ${seq}, reading again`);
				void resync();
			}, reorderMs);
		}
	};

	/** Reads C2, then applies what came in meanwhile; one read at a time, one more if asked. */
	function resync(): Promise<void> {
		if (reading) {
			readAgain = true;
			return reading;
		}
		reading = (async () => {
			do {
				readAgain = false;
				const read = await options.read().catch(() => null);
				if (stopped) return;
				seq = read;
			} while (readAgain && !stopped);
		})().finally(() => {
			reading = null;
			if (stopped) return;
			clearTimeout(gap);
			gap = undefined;
			for (const delta of waiting) pending.set(delta.seq, delta);
			waiting = [];
			drain();
			polling(!listening || seq === null);
		});
		return reading;
	}

	const onMessage = (data: unknown) => {
		const message = readMessage(data);
		if (message === null) return log('availability: ignored a message it does not know');
		if (message === 'ready') {
			listening = true;
			attempt = 0;
			void resync();
			return;
		}
		if (message.eventId !== options.eventId) return;
		if (reading) return void waiting.push(message);
		if (seq === null || message.seq <= seq) return; // polling shows it, or already shown
		pending.set(message.seq, message);
		drain();
	};

	const detach = (s: SocketLike) => {
		s.onmessage = null;
		s.onerror = null;
		s.onclose = null;
		s.close();
	};

	const dropped = (s: SocketLike | null) => {
		if (stopped || s !== socket) return;
		if (s) detach(s);
		socket = null;
		listening = false;
		polling(true);
		clearTimeout(retry);
		retry = setTimeout(connect, reconnectMs[Math.min(attempt++, reconnectMs.length - 1)]);
	};

	function connect() {
		if (stopped || !options.url) return;
		let s: SocketLike;
		try {
			s = options.open(options.url);
		} catch {
			return dropped(null);
		}
		socket = s;
		s.onmessage = (event) => onMessage(event.data);
		s.onerror = () => dropped(s);
		s.onclose = () => dropped(s);
	}

	void resync();
	connect();

	return () => {
		stopped = true;
		clearTimeout(retry);
		clearTimeout(gap);
		polling(false);
		if (socket) detach(socket);
		socket = null;
	};
}
