import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bands, INK, markSvg, perforation, stub } from './geometry.js';

describe('mark geometry', () => {
	it('keeps the bands inside the frame, stacked without gaps', () => {
		for (const [i, band] of bands.entries()) {
			expect(band.x).toBeGreaterThan(stub.x);
			expect(band.x + band.width).toBeLessThan(stub.x + stub.width);
			if (i > 0) expect(band.y).toBe(bands[i - 1].y + bands[i - 1].height);
		}
		expect(bands.map((b) => b.ink)).toEqual([INK.pink, INK.yellow, INK.green]);
	});

	it('runs the perforation across all three bands', () => {
		expect(perforation.y1).toBe(bands[0].y);
		expect(perforation.y2).toBe(bands.at(-1)!.y + bands.at(-1)!.height);
	});

	it('is the favicon that ships, byte for byte (run `npm run brand:icons` after a change)', () => {
		expect(readFileSync('static/favicon.svg', 'utf8')).toBe(markSvg() + '\n');
	});

	it('uses the same inks as the tokens', () => {
		const tokens = readFileSync('src/lib/design/tokens.css', 'utf8');
		for (const hex of Object.values(INK)) expect(tokens).toContain(hex);
	});
});
