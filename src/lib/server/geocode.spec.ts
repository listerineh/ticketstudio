import { describe, expect, it, vi } from 'vitest';
import { NOMINATIM_SEARCH, USER_AGENT, createGeocoder } from './geocode.js';

const QUITO = {
	display_name: 'Teatro Sucre, Quito, Ecuador',
	lat: '-0.2128949',
	lon: '-78.5094284'
};

/** A fake Nominatim and a fake clock: sleeping moves the clock. */
function setup(answer: () => Response | Promise<Response> = () => Response.json([QUITO])) {
	let clock = 1_000_000;
	const calls: { url: URL; headers: Headers; at: number }[] = [];
	const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
		calls.push({ url: new URL(String(input)), headers: new Headers(init?.headers), at: clock });
		return answer();
	}) as unknown as typeof globalThis.fetch;
	const search = createGeocoder({
		fetch,
		now: () => clock,
		sleep: async (ms) => {
			clock += ms;
		}
	});
	return { search, calls, tick: (ms: number) => (clock += ms) };
}

describe('address search on Nominatim (F4 b5)', () => {
	it('asks for 5 results in the page’s language, as TicketStudio, and keeps 5 decimals', async () => {
		const { search, calls } = setup();
		expect(await search('  Teatro   Sucre ', 'es')).toEqual({
			ok: true,
			places: [{ label: 'Teatro Sucre, Quito, Ecuador', lat: -0.21289, lng: -78.50943 }]
		});
		const [call] = calls;
		expect(`${call.url.origin}${call.url.pathname}`).toBe(NOMINATIM_SEARCH);
		expect(Object.fromEntries(call.url.searchParams)).toEqual({
			q: 'Teatro Sucre',
			format: 'jsonv2',
			limit: '5',
			'accept-language': 'es'
		});
		expect(call.headers.get('user-agent')).toBe(USER_AGENT);
	});

	it('refuses a query shorter than 3 or longer than 200 characters, without asking', async () => {
		const { search, calls } = setup();
		expect(await search(' ab ', 'en')).toEqual({ ok: false, reason: 'short' });
		expect(await search('x'.repeat(201), 'en')).toEqual({ ok: false, reason: 'short' });
		expect(calls).toHaveLength(0);
	});

	it('answers the same query again from its cache for a day, whatever the case', async () => {
		const { search, calls, tick } = setup();
		await search('Teatro Sucre', 'en');
		await search('teatro sucre', 'en');
		tick(23 * 60 * 60 * 1000);
		await search('TEATRO SUCRE', 'en');
		expect(calls).toHaveLength(1);
		await search('Teatro Sucre', 'es');
		expect(calls).toHaveLength(2);
		tick(2 * 60 * 60 * 1000);
		await search('Teatro Sucre', 'en');
		expect(calls).toHaveLength(3);
	});

	it('keeps a second between calls, and tells a caller that would wait too long it is busy', async () => {
		vi.useFakeTimers();
		try {
			const at: number[] = [];
			const search = createGeocoder({
				fetch: (async () => {
					at.push(Date.now());
					return Response.json([QUITO]);
				}) as unknown as typeof globalThis.fetch,
				now: () => Date.now(),
				sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
			});
			const pending = Promise.all(['aaa', 'bbb', 'ccc', 'ddd', 'eee'].map((q) => search(q, 'en')));
			await vi.runAllTimersAsync();
			const answers = await pending;
			expect(at.slice(1).map((t, i) => t - at[i])).toEqual([1000, 1000, 1000]);
			expect(answers.map((a) => a.ok)).toEqual([true, true, true, true, false]);
			expect(answers[4]).toEqual({ ok: false, reason: 'busy' });
		} finally {
			vi.useRealTimers();
		}
	});

	it('says busy on 429 and unavailable on an error, a bad answer or no answer; caches none', async () => {
		for (const [answer, reason] of [
			[() => new Response('slow down', { status: 429 }), 'busy'],
			[() => new Response('oops', { status: 503 }), 'unavailable'],
			[() => Response.json({ not: 'a list' }), 'unavailable'],
			[() => Promise.reject(new TypeError('fetch failed')), 'unavailable']
		] as const) {
			const { search, calls, tick } = setup(answer);
			expect(await search('Teatro Sucre', 'en')).toEqual({ ok: false, reason });
			tick(1000);
			await search('Teatro Sucre', 'en');
			expect(calls).toHaveLength(2);
		}
	});

	it('drops a place with coordinates off the globe', async () => {
		const { search } = setup(() => Response.json([{ ...QUITO, lat: '95' }, QUITO]));
		const found = await search('Teatro Sucre', 'en');
		expect(found.ok && found.places).toHaveLength(1);
	});
});
