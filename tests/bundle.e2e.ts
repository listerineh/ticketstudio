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
 * page by about 16 KB until 2026-11-30). The route's own layouts count too. Other routes'
 * nodes, loaded only on navigation, stay out. So do the modules a page imports only when the
 * visitor asks for them (ON_DEMAND): the pin picker's map (F4 b3). Read from the Vite manifest.
 */
function routeJsGzip(page: string): number {
	return [...firstLoad(page)].filter((f) => f.endsWith('.js')).reduce((sum, f) => sum + gzip(f), 0);
}

const gzip = (file: string) => gzipSync(readFileSync(join(CLIENT, file)), { level: 9 }).length;

type Manifest = Record<
	string,
	{ file: string; imports?: string[]; dynamicImports?: string[]; isEntry?: boolean }
>;
const manifest = (): Manifest =>
	JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Manifest;

/**
 * Imported only when the visitor asks: Leaflet behind "Show the map" (decision 1 of F4 b), and
 * the Unpublish dialog behind its button (F6 b5).
 */
const ON_DEMAND = [
	'src/lib/components/map-pin/leaflet-map.ts',
	'src/routes/admin/events/[id]/UnpublishDialog.svelte'
];

/** The files a first visit to a route downloads (see routeJsGzip). */
function firstLoad(page: string): Set<string> {
	const manifest_ = manifest();
	const generated = readFileSync('.svelte-kit/generated/build/client-optimized/app.js', 'utf8');
	// `"/events/[slug]": [~8,[3]]`: the page's node, then its layouts' (0, the root, is implied).
	const route = new RegExp(
		`"${page.replace(/[[\]]/g, '\\$&')}": \\[~?(\\d+)(?:,\\[([\\d,]*)\\])?`
	).exec(generated);
	if (!route) throw new Error(`route ${page} not in the client app`);
	const nodes = ['0', route[1], ...(route[2] ? route[2].split(',') : [])].join('|');
	const files = new Set<string>();
	const walk = (key: string) => {
		const entry = manifest_[key];
		if (!entry || files.has(entry.file)) return;
		files.add(entry.file);
		entry.imports?.forEach(walk);
		entry.dynamicImports
			?.filter((k) => !k.includes('/nodes/') && !ON_DEMAND.includes(k))
			.forEach(walk);
	};
	Object.keys(manifest_)
		.filter(
			(k) =>
				manifest_[k].isEntry &&
				new RegExp(`(entry|payload|app)\\.js$|nodes/(${nodes})\\.js$`).test(k)
		)
		.forEach(walk);
	return files;
}

test('the home page ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// The discovery list: the cards, the city picker (a plain form) and the empty state.
	const kb = routeJsGzip('/') / 1024;
	console.log(`home JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the event page ships at most 68 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// 60 KB until f4 (2026-12-08): following the event's live channel added 1.37 KB. 61 KB until
	// F3 c5 (2026-12-10): the Studio's venue editor shares the seat map, and the shared code splits
	// into more chunks (23 to 30), 61.8 KB with no new code here. Raised by the owner. 62 KB until
	// F3 d3a (same day): the wizard's limit step shares the stepper, which moves to its own chunk,
	// and the route table grows: 62.1 KB. Raised by the owner. 63 KB until F4 d2 (2026-12-14): the
	// Share button (ShareLink) adds 1.4 KB, 63.6 KB; loading its buttons on demand saved only
	// 0.3 KB. Raised by the owner. 64 KB until F5 a4 (2026-12-15): the Studio's referral codes
	// page grows the route table, 64.00 KB and just over. Raised by the owner.
	const kb = routeJsGzip('/events/[slug]') / 1024;
	console.log(`event page JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(68);
});

test('a section’s seat picker ships at most 73 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// The map, the pick and the hold live here, so the shared event link stays small. 65 KB
	// until e3 (2026-12-08): /orders put it 75 B over, from the route table every page loads.
	// 66 KB until f4 (same day): following the event's live channel added 1.37 KB. 67 KB until
	// F3 c5 (2026-12-10): the same chunk split as the event page, 68.0 KB. 68 KB until F3 d3a
	// (same day): the stepper, shared with the wizard, is its own 1.06 KB chunk, 68.8 KB. Both
	// raised by the owner. 69 KB until F5 a4 (2026-12-15): the referral codes page grows the
	// route table, 69.1 KB. Raised by the owner.
	const kb = routeJsGzip('/events/[slug]/[section]') / 1024;
	console.log(`seat picker JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(73);
});

test('checkout ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// Measured at 56.3 KB on its first build (2026-12-04): the hold, the countdown, the cards.
	const kb = routeJsGzip('/checkout/[holdId]') / 1024;
	console.log(`checkout JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the order page ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// Measured at 53.5 KB on its first build (2026-12-04): the status, the socket, the polling.
	const kb = routeJsGzip('/orders/[id]') / 1024;
	console.log(`order page JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('my tickets ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// Measured at 55.3 KB on its first build (2026-12-08): the list, the held rows' countdown.
	const kb = routeJsGzip('/orders') / 1024;
	console.log(`my tickets JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

// 64 KB until F6 b5 (2026-12-21): the event's console page and its on-demand Unpublish dialog
// (bits-ui) reshuffle the shared chunks, 64.1 KB. Raised by the owner.
test('the admin console ships at most 65 KB of JavaScript, gzipped (owner, F6 b5)', () => {
	// The console's home, Businesses, in the shared area shell (plan-admin.md, decision 6).
	const kb = routeJsGzip('/admin') / 1024;
	console.log(`admin console JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(65);
});

test('the console events list ships at most 64 KB of JavaScript, gzipped (F6 b, decision 9)', () => {
	// The filters' Select and the list; no form code from Businesses (plan-admin.md, decision 9).
	const kb = routeJsGzip('/admin/events') / 1024;
	console.log(`admin events JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test("an event's console page, its unpublish and its cancel page ship at most 64 KB each (F6 b5, c5)", () => {
	// The facts and the history; the dialog comes on demand, the form only on its own page.
	for (const [page, label] of [
		['/admin/events/[id]', 'admin event'],
		['/admin/events/[id]/unpublish', 'admin unpublish'],
		['/admin/events/[id]/cancel', 'admin cancel']
	]) {
		const kb = routeJsGzip(page) / 1024;
		console.log(`${label} JS: ${kb.toFixed(1)} KB gzip`);
		expect(kb, page).toBeLessThanOrEqual(64);
	}
});

test('the audit log ships at most 64 KB of JavaScript, gzipped (F6 b6, decision 9)', () => {
	const kb = routeJsGzip('/admin/audit') / 1024;
	console.log(`admin audit JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the console’s Reports ship at most 64 KB of JavaScript, gzipped (F6 slice d, decision 11)', () => {
	const kb = routeJsGzip('/admin/reports') / 1024;
	console.log(`admin reports JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the console’s Problems ship at most 64 KB of JavaScript, gzipped (F6 slice d, decision 11)', () => {
	const kb = routeJsGzip('/admin/problems') / 1024;
	console.log(`admin problems JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the Unpublish dialog loads only when the admin asks (F6 b5, decision 6)', () => {
	const all = manifest();
	const dialog = all[ON_DEMAND[1]];
	expect(dialog, 'the dialog is its own chunk').toBeDefined();
	// The dialog's chunk and what only it imports: bits-ui's Dialog, the form.
	const page = firstLoad('/admin/events/[id]');
	const chunks = new Set<string>();
	const walk = (k: string) => {
		const e = all[k];
		if (!e || chunks.has(e.file) || page.has(e.file)) return;
		chunks.add(e.file);
		e.imports?.forEach(walk);
	};
	walk(ON_DEMAND[1]);
	expect(page, 'the page loads the dialog first').not.toContain(dialog.file);
	const kb = [...chunks].reduce((sum, f) => sum + gzip(f), 0) / 1024;
	console.log(`unpublish dialog on demand: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeGreaterThan(0);
});

test('the Studio list ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// The list of my business's events, its badges and "Show more" (T2).
	const kb = routeJsGzip('/studio') / 1024;
	console.log(`studio list JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the venue list ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	const kb = routeJsGzip('/studio/venues') / 1024;
	console.log(`venue list JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('the venue editor ships at most 90 KB of JavaScript, gzipped (budget set in F3 c5)', () => {
	// The block editor with the box office's plan and seat map as its preview (T3).
	const kb = routeJsGzip('/studio/venues/[id]') / 1024;
	console.log(`venue editor JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(90);
});

test('the venue editor loads Leaflet only when the map opens (F4 b3, decision 1)', () => {
	const all = manifest();
	const map = all[ON_DEMAND[0]];
	expect(map, 'the map module is its own chunk').toBeDefined();
	// Leaflet's code and the map module's chunk: what "Show the map" downloads.
	const leaflet = Object.entries(all).find(([k]) => k.includes('node_modules/leaflet/'))?.[1];
	const chunks = new Set([map.file, ...(leaflet ? [leaflet.file] : [])]);
	for (const page of ['/studio/venues/[id]', '/studio/venues/new'])
		for (const f of chunks) expect(firstLoad(page), `${page} loads ${f} first`).not.toContain(f);
	const kb = [...chunks].reduce((sum, f) => sum + gzip(f), 0) / 1024;
	console.log(`map on demand (Leaflet and the picker's map): ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeGreaterThan(0);
});

test('the wizard ships at most 90 KB of JavaScript, gzipped (SPEC-studio budget, F3 d3)', () => {
	// The details, limit and review steps; d3b adds the layout step's block editor to this route.
	const kb = routeJsGzip('/studio/events/[id]/edit/[step=step]') / 1024;
	console.log(`wizard JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(90);
});

test('a new event ships at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	const kb = routeJsGzip('/studio/events/new') / 1024;
	console.log(`new event JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('an event’s referral codes ship at most 68 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// The list with each code's share component, and the form with its suggestion. 60 KB as the
	// other Studio pages until its first build (2026-12-15): 62.8 KB, half the page's own 5.5 KB
	// its en/es text. Raised by the owner. Slice d's link to the results takes it to 62.999 KB;
	// the 101st code's message is rendered on the server to stay under. 63 KB until the desktop
	// pass's a4 (2026-12-16): the Studio's own row (P1) and the bar's area word (P3) took it to
	// 63.6 KB. Raised by the owner to 65, leaving room for the rest of a4, while still looking for
	// savings.
	const kb = routeJsGzip('/studio/events/[id]/referrals') / 1024;
	console.log(`referral codes JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(68);
});

test('an event’s referral results ship at most 64 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// A plain table and its notes: nothing on it needs JavaScript beyond the app's own.
	const kb = routeJsGzip('/studio/events/[id]/referrals/results') / 1024;
	console.log(`referral results JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('an event’s Sales page ships at most 64 KB of JavaScript, gzipped (F6 slice d, decision 11)', () => {
	const kb = routeJsGzip('/studio/events/[id]/sales') / 1024;
	console.log(`sales JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(64);
});

test('an event’s Studio page ships at most 68 KB of JavaScript, gzipped (owner, desktop pass M1)', () => {
	// Raised by the owner on 2026-12-16 (desktop pass M1): room for motion and UI craft; the
	// speed budgets (LCP, INP) are unchanged. Earlier history below.
	// Status, tickets left, copy and share, and the details that save themselves (autosave and
	// the toaster are about 2 KB of it). Raised from 60 KB by the owner on 2026-12-10.
	const kb = routeJsGzip('/studio/events/[id]') / 1024;
	console.log(`event studio page JS: ${kb.toFixed(1)} KB gzip`);
	expect(kb).toBeLessThanOrEqual(68);
});
