import { describe, expect, it } from 'vitest';
import { readDetails, readLimit, readVersion } from './event-form.js';

const form = (fields: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(fields)) f.set(k, v);
	return f;
};
const NOW = Date.parse('2026-12-10T12:00:00Z');

describe('the details step', () => {
	it('reads a name, a date and time in Ecuador, and an optional description', () => {
		const read = readDetails(
			form({ name: '  Noche de cumbia ', date: '2027-03-06', time: '20:30', description: '' }),
			NOW
		);
		expect(read).toMatchObject({
			ok: true,
			details: { name: 'Noche de cumbia', startsAt: '2027-03-07T01:30:00.000Z' }
		});
		expect(read.ok && 'description' in read.details).toBe(false);
		const described = readDetails(
			form({ name: 'N', date: '2027-03-06', time: '20:30', description: ' Two bands. ' }),
			NOW
		);
		expect(described.ok && described.details.description).toBe('Two bands.');
	});

	it('names every problem at once and keeps what was typed', () => {
		const read = readDetails(
			form({ name: ' ', date: '2027-02-30', time: '20:00', description: 'x'.repeat(2001) }),
			NOW
		);
		expect(read).toMatchObject({
			ok: false,
			issues: ['name', 'date', 'description'],
			values: { date: '2027-02-30' }
		});
		expect(
			readDetails(form({ name: 'x'.repeat(201), date: '2027-03-06', time: '20:00' }), NOW)
		).toMatchObject({ ok: false, issues: ['name'] });
	});

	it('refuses a date that has passed', () => {
		expect(readDetails(form({ name: 'N', date: '2026-12-01', time: '20:00' }), NOW)).toMatchObject({
			ok: false,
			issues: ['past']
		});
	});
});

describe('the limit step (R2)', () => {
	it('one per account, or up to 1–10 per order; nothing is chosen for the business', () => {
		expect(readLimit(form({ limit: 'one_per_account' }))).toEqual({
			ok: true,
			limits: { onePerAccount: true }
		});
		expect(readLimit(form({ limit: 'per_order', maxPerOrder: '4' }))).toEqual({
			ok: true,
			limits: { maxPerOrder: 4 }
		});
		expect(readLimit(form({}))).toMatchObject({ ok: false, issue: 'choose' });
		for (const n of ['0', '11', '2.5', ''])
			expect(readLimit(form({ limit: 'per_order', maxPerOrder: n }))).toMatchObject({
				ok: false,
				issue: 'max'
			});
	});
});

it('reads the version the page was read at', () => {
	expect(readVersion(form({ version: '3' }))).toBe(3);
	expect(readVersion(form({ version: 'x' }))).toBeNull();
	expect(readVersion(form({}))).toBeNull();
});
