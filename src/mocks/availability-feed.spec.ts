import { afterEach, describe, expect, it } from 'vitest';
import type { Availability, AvailabilityDelta } from '#lib/api/schemas.js';
import {
	publishAvailability,
	resetAvailabilityFeed,
	subscribeAvailability
} from './availability-feed.js';
import './handlers.js'; // wires holds to the feed, as the mocked gateway does
import { placeHold, releaseHold, resetHolds } from './holds.js';
import { background, mixedEvent } from './venues.js';

const state = (seats: Availability['seats'], available = 10): Availability => ({
	eventId: mixedEvent.id,
	version: 1,
	seats,
	zones: { pista: { available } }
});

afterEach(() => {
	resetAvailabilityFeed();
	resetHolds();
});

describe('the mocked event channel feed', () => {
	it('numbers each change and sends only what changed; C2 carries the same seq', () => {
		const heard: AvailabilityDelta[] = [];
		subscribeAvailability(mixedEvent.id, (d) => heard.push(d));
		const first = publishAvailability(mixedEvent, () => state({ a: 'available', b: 'sold' }));
		expect(first.seq).toBe(1);
		const same = publishAvailability(mixedEvent, () => state({ a: 'available', b: 'sold' }));
		expect(same.seq).toBe(1);
		const next = publishAvailability(mixedEvent, () => state({ a: 'held', b: 'sold' }, 8));
		expect(next.seq).toBe(2);
		expect(heard.map((d) => d.seq)).toEqual([1, 2]);
		expect(heard[1]).toEqual({
			eventId: mixedEvent.id,
			seq: 2,
			seats: { a: 'held' },
			zones: { pista: { available: 8 } }
		});
	});

	it('stops sending to a listener that left, and keeps events apart', () => {
		const heard: number[] = [];
		const leave = subscribeAvailability(mixedEvent.id, (d) => heard.push(d.seq));
		subscribeAvailability('another', () => heard.push(-1));
		publishAvailability(mixedEvent, () => state({ a: 'available' }));
		leave();
		publishAvailability(mixedEvent, () => state({ a: 'sold' }));
		expect(heard).toEqual([1]);
	});

	it('sends a hold and its release on the event’s channel as they happen', () => {
		publishAvailability(mixedEvent, () => state({}));
		const heard: AvailabilityDelta[] = [];
		subscribeAvailability(mixedEvent.id, (d) => heard.push(d));
		const placed = placeHold(
			mixedEvent,
			'buyer-1',
			'k1',
			{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 2 }] },
			background
		);
		if (placed.kind !== 'created') throw new Error(placed.kind);
		releaseHold(placed.hold.holdId, 'buyer-1');
		const pista = heard.map((d) => d.zones.pista?.available).filter((a) => a !== undefined);
		expect(heard.map((d) => d.seq)).toEqual([2, 3]);
		expect(pista[1] - pista[0]).toBe(2);
	});
});
