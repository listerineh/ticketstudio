import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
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
