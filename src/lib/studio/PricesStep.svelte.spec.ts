import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { EventDraft } from '#lib/api/schemas.js';
import PricesStep from './PricesStep.svelte';
import { Autosave, type SaveAnswer } from './autosave.svelte.js';

// 2,000 seats in 20 blocks of 5 rows x 20 seats: 20 price fields, the most the step lays out
// for a room this size (Checkpoint F3, task F3-3).
const BLOCKS = 20;
const draft = EventDraft.parse({
	id: 'e0000000-0000-4000-8000-000000000001',
	slug: 'inp-prices',
	name: 'INP: prices',
	startsAt: '2030-01-01T20:00:00-05:00',
	currency: 'USD',
	status: 'draft',
	version: 1,
	capacity: 2000,
	createdBy: 'o0000000-0000-4000-8000-000000000001',
	createdAt: '2026-12-11T00:00:00Z',
	updatedAt: '2026-12-11T00:00:00Z',
	seatMap: {
		blocks: Array.from({ length: BLOCKS }, (_, b) => ({
			kind: 'seated' as const,
			id: `block-${b + 1}`,
			name: `Block ${b + 1}`,
			rows: Array.from({ length: 5 }, (_, r) => ({ label: String.fromCharCode(65 + r), seats: 20 }))
		}))
	}
});

describe('PricesStep', () => {
	it('stays quick while typing a price on a 2,000-seat layout (INP ≤ 200 ms)', async () => {
		let saves = 0;
		const saver = new Autosave(draft.version, {
			send: async (): Promise<SaveAnswer> => ({ kind: 'saved', version: draft.version + ++saves })
		});
		const durations: number[] = [];
		const observer = new PerformanceObserver((list) => {
			for (const e of list.getEntries()) durations.push(e.duration);
		});
		observer.observe({
			type: 'event',
			buffered: false,
			durationThreshold: 16
		} as PerformanceObserverInit);
		render(PricesStep, { draft, submit: () => {}, busy: false, saver });
		const price = page.getByRole('textbox', { name: 'Block 1', exact: true });
		await expect.element(page.getByRole('textbox', { name: `Block ${BLOCKS}` })).toBeVisible();
		await userEvent.click(price);
		const timed: number[] = [];
		// A person's pace, as in the block editor's probe (c4): a slow handler shows up as delay
		// on the next key.
		for (const key of '45.50') {
			const t0 = performance.now();
			await userEvent.keyboard(key);
			await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
			timed.push(performance.now() - t0);
			await new Promise((r) => setTimeout(r, 150));
		}
		await new Promise((r) => setTimeout(r, 300));
		observer.disconnect();
		await expect.element(price).toHaveValue('45.50');
		// The pause after typing saves the step once, with all 20 fields.
		await expect.poll(() => saves, { timeout: 3000 }).toBe(1);
		const worst = Math.max(0, ...durations);
		console.info(
			`INP probe, prices step, 2,000 seats in ${BLOCKS} blocks: event timing worst ${Math.round(worst)} ms (${durations.length} slow entries); key to frame worst ${Math.round(Math.max(...timed))} ms`
		);
		expect(worst).toBeLessThanOrEqual(200);
		expect(Math.max(...timed)).toBeLessThanOrEqual(200);
	});
});
