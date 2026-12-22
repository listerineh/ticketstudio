/**
 * Follows one order until it settles (c4): the notifier's socket when it can, polling when it
 * cannot. Each sign that something changed calls `refresh`, which reads the order again from
 * the server; the page decides from that answer whether to keep following.
 * - `ready`: the socket listens now; read once, in case the order settled before it did.
 * - a notification for this order: read it.
 * - no ticket, or the socket fails or closes: read every `pollMs` instead.
 */
export interface SocketLike {
	onmessage: ((event: { data: unknown }) => void) | null;
	onerror: ((event: unknown) => void) | null;
	onclose: ((event: unknown) => void) | null;
	close(): void;
}

export interface FollowOptions {
	orderId: string;
	/** The socket URL with a fresh ticket, or null when none can be had. */
	ticket: () => Promise<string | null>;
	open: (url: string) => SocketLike;
	refresh: () => unknown;
	/** Asked before each wait, so the pace may change without following again. */
	pollMs?: () => number;
}

export const POLL_MS = 3000;

export function followOrder(options: FollowOptions): () => void {
	const pollMs = options.pollMs ?? (() => POLL_MS);
	let stopped = false;
	let socket: SocketLike | null = null;
	let poll: ReturnType<typeof setTimeout> | null = null;

	const startPolling = () => {
		if (stopped || poll) return;
		const wait = () => {
			poll = setTimeout(() => {
				wait();
				void options.refresh();
			}, pollMs());
		};
		wait();
	};

	const onMessage = (data: unknown) => {
		let message: unknown;
		try {
			message = typeof data === 'string' ? JSON.parse(data) : null;
		} catch {
			return;
		}
		if (!message || typeof message !== 'object' || !('type' in message)) return;
		if (message.type === 'ready') void options.refresh();
		if (
			message.type === 'notification' &&
			'notification' in message &&
			typeof message.notification === 'object' &&
			message.notification !== null &&
			'orderId' in message.notification &&
			message.notification.orderId === options.orderId
		)
			void options.refresh();
	};

	void (async () => {
		let url: string | null;
		try {
			url = await options.ticket();
		} catch {
			url = null;
		}
		if (stopped) return;
		if (!url) return startPolling();
		try {
			socket = options.open(url);
		} catch {
			return startPolling();
		}
		socket.onmessage = (event) => onMessage(event.data);
		socket.onerror = () => startPolling();
		socket.onclose = () => startPolling();
	})();

	return () => {
		stopped = true;
		if (poll) clearTimeout(poll);
		poll = null;
		if (socket) {
			socket.onclose = null;
			socket.onerror = null;
			socket.onmessage = null;
			socket.close();
		}
	};
}

/** The browser's WebSocket, as the small surface `followOrder` uses. */
export function browserSocket(url: string): SocketLike {
	const ws = new WebSocket(url);
	const socket: SocketLike = {
		onmessage: null,
		onerror: null,
		onclose: null,
		close: () => ws.close()
	};
	ws.onmessage = (event) => socket.onmessage?.({ data: event.data });
	ws.onerror = (event) => socket.onerror?.(event);
	ws.onclose = (event) => socket.onclose?.(event);
	return socket;
}
