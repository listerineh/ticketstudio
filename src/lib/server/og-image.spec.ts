import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OG_HEIGHT, OG_WIDTH, drawable, nameFit, renderPoster } from './og-image.js';

const woff = readFileSync(
	new URL(
		'../../../node_modules/@fontsource/anton/files/anton-latin-400-normal.woff',
		import.meta.url
	)
);
const anton = woff.buffer.slice(woff.byteOffset, woff.byteOffset + woff.byteLength);

/** Width and height from a PNG's IHDR chunk. */
const size = (png: Uint8Array) => {
	const view = new DataView(png.buffer, png.byteOffset);
	return { width: view.getUint32(16), height: view.getUint32(20) };
};

describe('the share image (D4, decision 3)', () => {
	it('Anton draws Spanish and the dates, and nothing outside its latin file', () => {
		expect(drawable('Sábado de ñandú · 20:00 — €')).toBe(true);
		expect(drawable('Œuvre')).toBe(true);
		expect(drawable('東京の夜')).toBe(false);
		expect(drawable('Live 🎸')).toBe(false);
		expect(drawable('Αθήνα')).toBe(false);
	});

	it('the name is as large as one line allows, then two lines, never under 48 px', () => {
		expect(nameFit('Rock')).toEqual({ size: 136, lines: 1 });
		const medium = nameFit('Sample band live');
		expect(medium.lines).toBe(1);
		expect(medium.size).toBeGreaterThanOrEqual(72);
		expect(medium.size).toBeLessThan(136);
		const long = nameFit('The longest festival name anyone has typed into the Studio wizard');
		expect(long.lines).toBe(2);
		expect(long.size).toBeGreaterThanOrEqual(48);
		expect(long.size).toBeLessThanOrEqual(88);
		expect(nameFit('x'.repeat(120))).toEqual({ size: 48, lines: 2 });
	});

	it('renders a 1200 × 630 PNG', async () => {
		const names = [
			'Rock',
			'Sample band live (sample data)',
			'The longest festival name anyone has typed into the Studio wizard, and then some more'
		];
		for (const [i, name] of names.entries()) {
			const png = await renderPoster({ name, date: 'sáb, 20 dic, 20:00', city: 'Cuenca' }, anton);
			expect([...png.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
			expect(size(png)).toEqual({ width: OG_WIDTH, height: OG_HEIGHT });
			// OG_SAMPLES=<dir> keeps them, to look at.
			if (process.env.OG_SAMPLES) writeFileSync(`${process.env.OG_SAMPLES}/og-${i}.png`, png);
		}
	});
});
