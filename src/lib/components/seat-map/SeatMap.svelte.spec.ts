import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { SeatState } from '#lib/api/schemas.js';
import { blocksOf } from '#lib/api/layout.js';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import { availabilityFor, largeEvent, mixedEvent } from '../../../mocks/venues.js';
import SeatMap from './SeatMap.svelte';
import { type SeatedLayout, layoutBlocks } from './seat-model.js';

const platea = layoutBlocks(blocksOf(mixedEvent.seatMap))[0] as SeatedLayout;
const sala = layoutBlocks(blocksOf(largeEvent.seatMap))[0] as SeatedLayout;

const props = (layout: SeatedLayout, states: ReadonlyMap<string, SeatState> | null) => ({
	layout,
	states,
	currency: 'USD',
	locale: 'en'
});

describe('SeatMap', () => {
	it('is a grid of rows and seats, each named with its row, number, price and state', async () => {
		const states = new Map<string, SeatState>([
			['platea-A-2', 'available'],
			['platea-A-3', 'sold'],
			['platea-A-4', 'held']
		]);
		const { container } = render(SeatMap, props(platea, states));
		await expect.element(page.getByRole('grid', { name: 'Platea: seat map' })).toBeVisible();
		await expect.element(page.getByRole('row', { name: 'Row A' })).toBeInTheDocument();
		await expect
			.element(page.getByRole('gridcell', { name: 'Platea, row A, seat 3, $35, sold' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('gridcell', { name: 'Platea, row A, seat 4, $35, held by someone' }))
			.toBeInTheDocument();
		// Removed seats do not exist: A-1 and A-12.
		expect(container.querySelector('[data-seat="platea-A-1"]')).toBeNull();
		await expectNoAxeViolations(container);
	});

	it('says "checking" instead of guessing before availability arrives', async () => {
		render(SeatMap, props(platea, null));
		await expect
			.element(page.getByRole('gridcell', { name: 'Platea, row A, seat 2, $35, checking' }))
			.toBeInTheDocument();
	});

	it('has one tab stop and moves with the arrow keys, Home and End', async () => {
		const { container } = render(
			SeatMap,
			props(platea, new Map(Object.entries(availabilityFor(mixedEvent).seats)))
		);
		const tabbable = () => container.querySelectorAll('[role="gridcell"][tabindex="0"]');
		expect(tabbable()).toHaveLength(1);
		(tabbable()[0] as SVGElement).focus();
		await userEvent.keyboard('{ArrowDown}');
		await userEvent.keyboard('{End}');
		expect(document.activeElement?.getAttribute('data-seat')).toBe('platea-B-12');
		await userEvent.keyboard('{Home}');
		expect(document.activeElement?.getAttribute('data-seat')).toBe('platea-B-1');
		expect(tabbable()).toHaveLength(1);
	});

	it('stays responsive with 2,000 seats: no key press takes over 100 ms (INP budget)', async () => {
		const durations: number[] = [];
		const observer = new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) durations.push(entry.duration);
		});
		observer.observe({
			type: 'event',
			buffered: false,
			durationThreshold: 16
		} as PerformanceObserverInit);

		const started = performance.now();
		const { container } = render(
			SeatMap,
			props(sala, new Map(Object.entries(availabilityFor(largeEvent).seats)))
		);
		expect(container.querySelectorAll('[role="gridcell"]')).toHaveLength(2000);
		const renderMs = performance.now() - started;

		(container.querySelector('[role="gridcell"][tabindex="0"]') as SVGElement).focus();
		for (const key of [
			'ArrowRight',
			'ArrowDown',
			'ArrowDown',
			'End',
			'ArrowUp',
			'Home',
			'ArrowRight'
		]) {
			await userEvent.keyboard(`{${key}}`);
		}
		await new Promise((r) => setTimeout(r, 100));
		observer.disconnect();
		const worst = Math.max(0, ...durations);
		console.log(
			`2,000 seats: render ${renderMs.toFixed(0)} ms, worst key press ${worst.toFixed(0)} ms`
		);
		expect(worst).toBeLessThanOrEqual(100);
	});
});

describe('SeatMap, selectable (slice b)', () => {
	const states = new Map<string, SeatState>([
		['platea-A-2', 'available'],
		['platea-A-3', 'sold']
	]);

	it('marks picked seats with aria-selected and names them as picked', async () => {
		const { container } = render(SeatMap, {
			...props(platea, states),
			selected: new Set(['platea-A-2']),
			ontoggle: () => {}
		});
		await expect
			.element(page.getByRole('gridcell', { name: 'Platea, row A, seat 2, $35, selected' }))
			.toHaveAttribute('aria-selected', 'true');
		expect(container.querySelector('[data-seat="platea-A-3"]')?.getAttribute('aria-selected')).toBe(
			'false'
		);
		await expectNoAxeViolations(container);
	});

	it('a click or Space asks to toggle the seat; read-only maps have no aria-selected', async () => {
		const ontoggle = vi.fn();
		const { container } = render(SeatMap, {
			...props(platea, states),
			selected: new Set<string>(),
			ontoggle
		});
		const seat = container.querySelector('[data-seat="platea-A-2"]') as SVGElement;
		seat.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(ontoggle).toHaveBeenLastCalledWith('platea-A-2');
		seat.focus();
		await userEvent.keyboard(' ');
		expect(ontoggle).toHaveBeenCalledTimes(2);

		const readOnly = render(SeatMap, props(platea, states));
		expect(readOnly.container.querySelector('[aria-selected]')).toBeNull();
	});

	it('picking on 2,000 seats stays under 100 ms per press (INP budget)', async () => {
		const durations: number[] = [];
		const observer = new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) durations.push(entry.duration);
		});
		observer.observe({
			type: 'event',
			buffered: false,
			durationThreshold: 16
		} as PerformanceObserverInit);
		const all = new Map(Object.entries(availabilityFor(largeEvent).seats));
		let selected = $state(new Set<string>());
		const { container } = render(SeatMap, {
			...props(sala, all),
			get selected() {
				return selected;
			},
			ontoggle: (id: string) => {
				const next = new Set(selected);
				if (next.has(id)) next.delete(id);
				else next.add(id);
				selected = next;
			}
		});
		(container.querySelector('[role="gridcell"][tabindex="0"]') as SVGElement).focus();
		for (const key of [' ', 'ArrowRight', ' ', 'ArrowRight', ' ', 'ArrowDown', ' ']) {
			await userEvent.keyboard(key === ' ' ? ' ' : `{${key}}`);
		}
		await new Promise((r) => setTimeout(r, 100));
		observer.disconnect();
		const worst = Math.max(0, ...durations);
		console.log(`2,000 seats: worst pick ${worst.toFixed(0)} ms`);
		expect(worst).toBeLessThanOrEqual(100);
		expect(container.querySelectorAll('[aria-selected="true"]').length).toBeGreaterThan(0);
	});
});
