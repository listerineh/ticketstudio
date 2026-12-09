import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Availability } from '#lib/api/schemas.js';
import { LiveAvailability } from './live.svelte.js';

const EVENT = 'e0000000-0000-4000-8000-000000000002';

function answers(...bodies: Partial<Availability>[]) {
	const queue = bodies.map((b) => ({
		eventId: EVENT,
		version: 1,
		seats: {},
		zones: {},
		...b
	}));
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(JSON.stringify(queue.shift()), { status: 200 }))
	);
}

const delta = (seq: number, seats = {}, zones = {}) => ({ eventId: EVENT, seq, seats, zones });

afterEach(() => vi.unstubAllGlobals());

describe('LiveAvailability', () => {
	it('shows a read and resolves to its seq; a failed read resolves to null', async () => {
		answers({ seq: 4, seats: { 'A-1': 'available' }, zones: { pista: { available: 10 } } });
		const live = new LiveAvailability(() => '/availability');
		expect(live.states).toBeNull();
		expect(await live.refresh()).toBe(4);
		expect(live.states?.get('A-1')).toBe('available');
		expect(live.changes).toBe(1);

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('', { status: 503 }))
		);
		expect(await live.refresh()).toBeNull();
		expect(live.failed).toBe(true);
		expect(live.states?.get('A-1')).toBe('available');
	});

	it('applies changes after the read, merges zones, and skips what the state includes', async () => {
		answers({
			seq: 4,
			seats: { 'A-1': 'available', 'A-2': 'available' },
			zones: { pista: { available: 10 }, vip: { available: 2 } }
		});
		const live = new LiveAvailability(() => '/availability');
		await live.refresh();
		live.apply(delta(4, { 'A-1': 'sold' })); // already in the read
		expect(live.states?.get('A-1')).toBe('available');
		live.apply(delta(5, { 'A-1': 'held' }, { pista: { available: 8 } }));
		expect(live.states?.get('A-1')).toBe('held');
		expect(live.zones).toEqual({ pista: { available: 8 }, vip: { available: 2 } });
		expect(live.changes).toBe(2);
	});

	it('keeps what it shows when a read answers older than the changes applied', async () => {
		answers({ seq: 4, seats: { 'A-1': 'available' } }, { seq: 5, seats: { 'A-1': 'available' } });
		const live = new LiveAvailability(() => '/availability');
		await live.refresh();
		live.apply(delta(5, { 'A-1': 'held' }));
		live.apply(delta(6, { 'A-1': 'sold' }));
		expect(await live.refresh()).toBe(6);
		expect(live.states?.get('A-1')).toBe('sold');
	});

	it('a read with the checksum it showed before a change still repaints', async () => {
		// version 1 is "A-1 available"; a change made it held; the seat is free again in C2.
		answers(
			{ seq: 4, version: 1, seats: { 'A-1': 'available' } },
			{ seq: 6, version: 1, seats: { 'A-1': 'available' } }
		);
		const live = new LiveAvailability(() => '/availability');
		await live.refresh();
		live.apply(delta(5, { 'A-1': 'held' }));
		await live.refresh();
		expect(live.states?.get('A-1')).toBe('available');
	});
});
