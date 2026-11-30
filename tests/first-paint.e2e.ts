import { expect, test } from '@playwright/test';

// What the first paint needs arrives with the HTML: no stylesheet to wait for, and the two
// fonts of the first screen requested before any CSS is parsed (Lighthouse LCP, 2026-11-30).
test('the home page HTML carries its CSS and preloads its fonts', async ({ request }) => {
	const html = await (await request.get('/')).text();
	const head = html.slice(0, html.indexOf('</head>'));
	// SvelteKit keeps a disabled, never-matching <link> beside inlined CSS for Vite's sake; only
	// an enabled stylesheet would block the first paint.
	const blocking = [...head.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)]
		.map((m) => m[0])
		.filter((tag) => !tag.includes('disabled'));
	expect(blocking).toEqual([]);
	expect(head).toMatch(/<style[^>]*>[^<]*--ink-black/);
	const preloads = [
		...head.matchAll(/<link rel="preload" href="([^"]+)" as="font"[^>]*crossorigin/g)
	].map((m) => m[1]);
	expect(preloads.some((u) => u.includes('anton-latin-400-normal'))).toBe(true);
	expect(preloads.some((u) => u.includes('geist-latin-wght-normal'))).toBe(true);
	// Only the Latin subset of Anton ships: the others had no unicode-range and always downloaded.
	expect(html).not.toContain('anton-latin-ext');
});
