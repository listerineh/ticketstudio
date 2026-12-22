import { describe, expect, it } from 'vitest';
import { calledOff } from './called-off.js';

const cancellation = { at: '2026-12-22T12:00:00.000Z', reason: 'The artist is ill.' };

describe('an order whose event was cancelled (C25)', () => {
	it('says the reason its refund carries', () => {
		expect(calledOff({ cause: 'event_cancelled', message: 'No venue.' }, cancellation)).toEqual({
			reason: 'No venue.'
		});
		expect(calledOff({ cause: 'event_cancelled', message: null }, undefined)).toEqual({
			reason: null
		});
	});

	it('goes by the event until the refund is asked for', () => {
		expect(calledOff(null, cancellation)).toEqual({ reason: 'The artist is ill.' });
		expect(calledOff(undefined, undefined)).toBeNull();
	});

	it('leaves a refund for a lapsed hold alone, even if the event is cancelled later', () => {
		expect(calledOff({ cause: 'hold_lapsed', message: null }, cancellation)).toBeNull();
	});
});
