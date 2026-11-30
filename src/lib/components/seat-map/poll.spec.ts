import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Visibility, changedSeats, poll } from './poll.js';

function fakeVisibility(visible = true) {
	let listener = () => {};
	const v: Visibility & { set(visible: boolean): void } = {
		isVisible: () => visible,
		onChange: (l) => {
			listener = l;
			return () => (listener = () => {});
		},
		set(next) {
			visible = next;
			listener();
		}
	};
	return v;
}

describe('poll', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('runs every interval while visible', async () => {
		const task = vi.fn(async () => {});
		const stop = poll(task, { intervalMs: 5000, visibility: fakeVisibility() });
		await vi.advanceTimersByTimeAsync(15_000);
		expect(task).toHaveBeenCalledTimes(3);
		stop();
	});

	it('pauses while hidden and catches up at once when visible again', async () => {
		const task = vi.fn(async () => {});
		const visibility = fakeVisibility();
		const stop = poll(task, { intervalMs: 5000, visibility });
		visibility.set(false);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(task).not.toHaveBeenCalled();
		visibility.set(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(task).toHaveBeenCalledTimes(1);
		stop();
	});

	it('never overlaps a slow request, and stops for good', async () => {
		let inFlight = 0;
		let most = 0;
		const task = vi.fn(async () => {
			most = Math.max(most, ++inFlight);
			await new Promise((r) => setTimeout(r, 12_000));
			inFlight--;
		});
		const stop = poll(task, { intervalMs: 5000, visibility: fakeVisibility() });
		await vi.advanceTimersByTimeAsync(40_000);
		expect(most).toBe(1);
		stop();
		const calls = task.mock.calls.length;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(task).toHaveBeenCalledTimes(calls);
	});
});

describe('changedSeats', () => {
	it('lists only the seats whose state moved', () => {
		const current = new Map([
			['a-A-1', 'available'],
			['a-A-2', 'held']
		] as const);
		expect(
			changedSeats(current, { 'a-A-1': 'available', 'a-A-2': 'sold', 'a-A-3': 'held' })
		).toEqual([
			['a-A-2', 'sold'],
			['a-A-3', 'held']
		]);
	});
});
