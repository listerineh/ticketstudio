/**
 * Keeps a seat map current while the event's live channel is down (follow-availability): one
 * request every `intervalMs` while the page is visible, none while it is hidden, one right away
 * when it comes back. Never two requests in flight.
 */
import type { SeatState } from '#lib/api/schemas.js';

export interface Visibility {
	isVisible(): boolean;
	/** Subscribes; returns the unsubscribe. */
	onChange(listener: () => void): () => void;
}

export const documentVisibility = (): Visibility => ({
	isVisible: () => document.visibilityState === 'visible',
	onChange: (listener) => {
		document.addEventListener('visibilitychange', listener);
		return () => document.removeEventListener('visibilitychange', listener);
	}
});

export function poll(
	task: () => Promise<void>,
	{ intervalMs, visibility }: { intervalMs: number; visibility: Visibility }
): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let running = false;
	let stopped = false;

	const schedule = () => {
		clearTimeout(timer);
		if (!stopped && visibility.isVisible()) timer = setTimeout(run, intervalMs);
	};
	const run = async () => {
		if (running || stopped || !visibility.isVisible()) return;
		running = true;
		try {
			await task();
		} finally {
			running = false;
			schedule();
		}
	};
	const unsubscribe = visibility.onChange(() => {
		if (visibility.isVisible()) void run();
		else clearTimeout(timer);
	});
	schedule();

	return () => {
		stopped = true;
		clearTimeout(timer);
		unsubscribe();
	};
}

/** The seats whose state differs, so only those repaint. */
export function changedSeats(
	current: ReadonlyMap<string, SeatState>,
	next: Record<string, SeatState>
): [string, SeatState][] {
	return Object.entries(next).filter(([id, state]) => current.get(id) !== state);
}
