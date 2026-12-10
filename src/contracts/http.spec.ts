import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HTTP_CONTRACTS, exportHttpContracts } from './http.js';

const DIR = 'contracts/http';
const committed = (path: string) => readFileSync(join(DIR, path), 'utf8');
const filesIn = (dir: string) =>
	readdirSync(join(DIR, dir), { withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => join(dir, e.name));

describe('the HTTP contracts in contracts/http', () => {
	const exported = exportHttpContracts();

	it('are exactly what the zod schemas export: run `npm run contracts:export` after a change', () => {
		expect([...filesIn(''), ...filesIn('examples')].sort()).toEqual([...exported.keys()].sort());
		for (const [path, text] of exported) expect(committed(path), path).toBe(text);
	});

	it.each(HTTP_CONTRACTS.map((c) => [`${c.name}.v${c.version ?? 1}`, c] as const))(
		'%s: its example passes the zod schema and the committed JSON Schema',
		(stem, c) => {
			const example: unknown = JSON.parse(committed(`examples/${stem}.json`));
			expect(c.schema.safeParse(example).error).toBeUndefined();
			const fromFile = z.fromJSONSchema(JSON.parse(committed(`${stem}.schema.json`)));
			expect(fromFile.safeParse(example).error).toBeUndefined();
		}
	);
});
