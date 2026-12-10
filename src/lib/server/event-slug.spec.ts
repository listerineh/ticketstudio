import { describe, expect, it } from 'vitest';
import { eventSlug, slugStem } from './event-slug.js';

describe("a new event's slug (slice d)", () => {
	it('reads as the name, in lowercase ASCII words', () => {
		expect(slugStem('Noche de Cumbia')).toBe('noche-de-cumbia');
		expect(slugStem('  Año Nuevo — ¡Quito!  ')).toBe('ano-nuevo-quito');
		expect(slugStem('Ñandú & Café 2027')).toBe('nandu-cafe-2027');
	});

	it('falls back to "event" when the name has no letters or digits', () => {
		expect(slugStem('¡¡¡ !!!')).toBe('event');
	});

	it('keeps the stem short, so the whole slug fits catalog’s 80 characters', () => {
		const slug = eventSlug('a very long name '.repeat(20));
		expect(slug.length).toBeLessThanOrEqual(80);
		expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
	});

	it('adds four random characters from an alphabet without look-alikes', () => {
		expect(eventSlug('Show', () => new Uint8Array([0, 1, 31, 32]))).toBe('show-ab9a');
		const suffixes = new Set(Array.from({ length: 50 }, () => eventSlug('Show').slice(-4)));
		expect(suffixes.size).toBeGreaterThan(45);
		for (const s of suffixes) expect(s).toMatch(/^[a-km-np-z2-9]{4}$/);
	});
});
