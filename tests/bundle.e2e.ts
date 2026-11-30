import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

// Playwright's web server builds the app first, so the client output is fresh here.
const CLIENT = '.svelte-kit/output/client';

const files = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? files(path) : [path];
	});

test('no server-only code reaches the browser bundle', () => {
	const shipped = files(CLIENT)
		.filter((f) => /\.(js|mjs|css|html|json)$/.test(f))
		.map((f) => readFileSync(f, 'utf8'))
		.join('\n');
	// Strings that exist only in src/lib/server and the mocks.
	for (const marker of ['broke the contract', 'contract_mismatch', 'Bearer ${', 'gateway.mock'])
		expect(shipped, marker).not.toContain(marker);
});

/**
 * JavaScript a first visit to a route downloads, gzipped: SvelteKit's client entry, the app,
 * the root layout and the route's page, with every static import and the startup's dynamic
 * ones (the client router is a dynamic import of the entry; leaving it out undercounted every
 * page by about 16 KB until 2026-11-30). Other routes' nodes, loaded only on navigation, stay
 * out. Read from the Vite manifest.
 */
function routeJsGzip(page: string): number {
	const manifest = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ file: string; imports?: string[]; dynamicImports?: string[]; isEntry?: boolean }
	>;
	const generated = readFileSync('.svelte-kit/generated/build/client-optimized/app.js', 'utf8');
	const node = new RegExp(`"${page.replace(/[[\]]/g, '\\$&')}": \\[~?(\\d+)`).exec(generated)?.[1];
	if (!node) throw new Error(`route ${page} not in the client app`);
	const files = new Set<string>();
	const walk = (key: string) => {
		const entry = manifest[key];
		if (!entry || files.has(entry.file)) return;
		files.add(entry.file);
		entry.imports?.forEach(walk);
		entry.dynamicImports?.filter((k) => !k.includes('/nodes/')).forEach(walk);
	};
	Object.keys(manifest)
		.filter(
			(k) =>
				manifest[k].isEntry &&
				new RegExp(`(entry|payload|app)\\.js$|nodes/(0|${node})\\.js$`).test(k)
		)
		.forEach(walk);
	return [...files]
		.filter((f) => f.endsWith('.js'))
		.reduce((sum, f) => sum + gzipSync(readFileSync(join(CLIENT, f)), { level: 9 }).length, 0);
}

test('the event page ships at most 60 KB of JavaScript, gzipped (SPEC budget)', () => {
	const kb = routeJsGzip('/events/[slug]') / 1024;
	console.log(`event page JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(60);
});
