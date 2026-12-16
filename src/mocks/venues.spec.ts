import { afterEach, describe, expect, it, vi } from 'vitest';
import { availabilityFor, mixedEvent, resetAvailability } from './venues.js';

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
});
