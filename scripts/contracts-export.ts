/**
 * Writes the HTTP and WebSocket contracts TicketStudio reads as JSON Schema files, with an
 * example each (src/contracts/http.ts): to `contracts/http/` by default, or to the folder given,
 * such as ticketmesh's `contracts/http/`. Files the export no longer makes are removed.
 *
 *   npm run contracts:export
 *   npm run contracts:export -- ../ticketmesh/contracts/http
 *
 * Vite loads the module, so it resolves `#lib/…` and the app's `.js` imports of `.ts` files.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createServer } from 'vite';

const out = resolve(process.argv[2] ?? 'contracts/http');
const vite = await createServer({
	configFile: false,
	logLevel: 'error',
	appType: 'custom',
	server: { middlewareMode: true, hmr: false, ws: false },
	optimizeDeps: { noDiscovery: true, include: [] }
});
try {
	const { exportHttpContracts } = await vite.ssrLoadModule('/src/contracts/http.ts');
	const files = (exportHttpContracts as () => Map<string, string>)();
	for (const name of ['', 'examples'])
		for (const f of readdirSync(join(out, name), { withFileTypes: true }).filter((e) => e.isFile()))
			if (!files.has(join(name, f.name))) rmSync(join(out, name, f.name));
	for (const [path, text] of files) {
		mkdirSync(dirname(join(out, path)), { recursive: true });
		writeFileSync(join(out, path), text);
	}
	console.log(`${files.size} files in ${out}`);
} finally {
	await vite.close();
}
