import { afterEach, describe, expect, it, vi } from 'vitest';
import { placeHold, resetHolds } from './holds.js';
import { availabilityFor, background, mixedEvent, resetAvailability } from './venues.js';

const seated =
	mixedEvent.seatMap && 'blocks' in mixedEvent.seatMap
		? mixedEvent.seatMap.blocks.filter((b) => b.kind === 'seated')
		: [];

/** The states of one section's seats, in a fixed order. */
const section = (seats: Record<string, string>, blockId: string) =>
	Object.keys(seats)
		.filter((id) => id.startsWith(`${blockId}`))
		.sort()
		.map((id) => seats[id])
		.join();

describe('the simulated buyer in the mock availability', () => {
	afterEach(() => {
		vi.useRealTimers();
		resetAvailability();
	});

	// a7 (tests/storefront.e2e.ts): a map reads availability on load and again 5 s later, while
	// other tests read the same event in between. Each section must look different on the second
	// read however many reads came between, or the map has nothing to repaint.
	it('shows a section changed on a read 4 to 7 s later, whatever was read in between', () => {
		expect(seated.length).toBeGreaterThan(0);
		vi.useFakeTimers();
		const start = new Date('2027-01-01T00:00:00.000Z').getTime();
		for (let gap = 4; gap <= 7; gap++)
			for (let between = 0; between <= 40; between++)
				for (const offset of [0, 300, 999]) {
					vi.setSystemTime(start + offset);
					const first = availabilityFor(mixedEvent).seats;
					for (let i = 0; i < between; i++) {
						vi.setSystemTime(start + offset + ((i + 1) * gap * 1000) / (between + 1));
						availabilityFor(mixedEvent);
					}
					vi.setSystemTime(start + offset + gap * 1000);
					const second = availabilityFor(mixedEvent).seats;
					for (const block of seated)
						expect(
							section(second, block.id),
							`${block.id}: ${gap} s, ${between} reads between`
						).not.toBe(section(first, block.id));
				}
	});

	// The c4 timing test in CI (tests/storefront.e2e.ts): once the run had taken Platea's front
	// half, the first free seat was in the back half, the buyer took it between the test's read
	// and its page load, and the pick left the page. Tests pick the first free seats outside b3
	// (7 seats), at most an order's 6, so the buyer leaves the first 13 free seats alone.
	it('never takes one of the first 13 free seats, even with the front half gone', () => {
		vi.useFakeTimers();
		const start = new Date('2027-01-01T00:00:00.000Z').getTime();
		vi.setSystemTime(start);
		resetHolds();
		const platea = Object.entries(availabilityFor(mixedEvent, { buyer: false }).seats).filter(
			([id]) => id.startsWith('platea-')
		);
		const front = platea.slice(0, Math.floor(platea.length / 2));
		const free = front.filter(([, s]) => s === 'available').map(([id]) => id);
		for (let i = 0; i < free.length; i += 6) {
			const result = placeHold(
				mixedEvent,
				`buyer-${i}`,
				`key-${i}`,
				{ eventId: mixedEvent.id, seatIds: free.slice(i, i + 6) },
				background
			);
			expect(result.kind).toBe('created');
		}
		for (let second = 0; second < platea.length; second++) {
			vi.setSystemTime(start + second * 1000);
			const now = availabilityFor(mixedEvent, { buyer: false }).seats;
			const firstFree = Object.keys(now)
				.filter((id) => id.startsWith('platea-') && now[id] === 'available')
				.slice(0, 13);
			const seen = availabilityFor(mixedEvent).seats;
			for (const id of firstFree) expect(seen[id], `${id} at ${second} s`).toBe('available');
		}
		resetHolds();
	});
});
