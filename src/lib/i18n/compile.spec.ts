import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Paraglide is compiled twice: by the Vite plugin (dev, build) and by `npm run i18n` (check,
// CI). If their strategies differ, whichever ran last wins, and without `url` first the
// cookie overrides the URL: /studio stays Spanish after choosing English.
describe('Paraglide compile settings', () => {
	const vite = readFileSync('vite.config.ts', 'utf8');
	const script: string = JSON.parse(readFileSync('package.json', 'utf8')).scripts.i18n;

	it('uses the same strategy in the Vite plugin and in npm run i18n', () => {
		const fromVite = JSON.parse(
			vite.match(/strategy:\s*(\[[^\]]*\])/)![1].replaceAll("'", '"')
		) as string[];
		const fromScript = script
			.match(/--strategy ((?:[a-zA-Z]+ ?)+)/)![1]
			.trim()
			.split(' ');
		expect(fromScript).toEqual(fromVite);
		expect(fromVite[0]).toBe('url');
	});

	it('emits type declarations in both', () => {
		expect(vite).toContain('emitTsDeclarations: true');
		expect(script).toContain('--emit-ts-declarations');
	});
});
