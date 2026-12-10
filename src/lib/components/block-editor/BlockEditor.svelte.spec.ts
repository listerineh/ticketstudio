import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import BlockEditor from './BlockEditor.svelte';
import { bigRoom, concert } from './fixtures.js';

const props = (layout = concert) => ({ layout, locale: 'en', previewDelayMs: 0 });
const status = () => page.getByRole('status');
const blocks = () => page.getByRole('list', { name: 'Blocks' });

describe('BlockEditor', () => {
	it('lists the blocks, edits the selected one, and previews it as the buyer sees it', async () => {
		const { container } = render(BlockEditor, props());
		const first = concert.blocks[0];
		await expect
			.element(blocks().getByRole('button', { name: new RegExp(`^${first.name}`), pressed: true }))
			.toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'What the buyer sees' })).toBeVisible();
		if (first.kind === 'seated')
			await expect
				.element(page.getByRole('grid', { name: `${first.name}: seat map` }))
				.toBeInTheDocument();
		// No prices in a saved layout: the seat's name says none.
		const cell = container.querySelector('[role="gridcell"]');
		expect(cell?.getAttribute('aria-label')).not.toMatch(/\$/);
		await expectNoAxeViolations(container);
	});

	it('moves a block with Alt + arrows and says where it went', async () => {
		render(BlockEditor, props());
		const [a, b] = concert.blocks;
		const button = blocks().getByRole('button', { name: new RegExp(`^${a.name}`), pressed: true });
		await userEvent.click(button);
		await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
		await expect
			.element(status())
			.toHaveTextContent(`${a.name} is now 2 of ${concert.blocks.length}.`);
		await expect.element(button).toHaveFocus();
		const items = page
			.getByRole('listitem')
			.elements()
			.map((li) => li.textContent ?? '');
		expect(items.findIndex((t) => t.includes(b.name))).toBeLessThan(
			items.findIndex((t) => t.includes(a.name))
		);
		// At the top, up does nothing and announces nothing new.
		await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
		await expect
			.element(status())
			.toHaveTextContent(`${a.name} is now 1 of ${concert.blocks.length}.`);
	});

	it('moves with the buttons too, and removing focuses the neighbour', async () => {
		render(BlockEditor, props());
		const [a, b] = concert.blocks;
		await page.getByRole('button', { name: `Move ${a.name} down` }).click();
		await expect.element(status()).toHaveTextContent(`${a.name} is now 2`);
		await page.getByRole('button', { name: `Remove ${b.name}` }).click();
		await expect.element(status()).toHaveTextContent(`${b.name} removed.`);
		await expect
			.element(blocks().getByRole('button', { name: new RegExp(`^${a.name}`) }))
			.toHaveFocus();
	});

	it('adds blocks with free names and names what needs fixing', async () => {
		const { container } = render(BlockEditor, props());
		await page.getByRole('button', { name: 'Add standing zone' }).click();
		await expect.element(status()).toHaveTextContent('Standing added.');
		await page.getByRole('button', { name: 'Add standing zone' }).click();
		await expect.element(status()).toHaveTextContent('Standing 2 added.');
		const name = page.getByRole('textbox', { name: 'Block name' });
		await userEvent.clear(name);
		await userEvent.type(name, 'Standing');
		await expect.element(name).toHaveAccessibleDescription(/Another block has this name/);
		await expect.element(name).toHaveAttribute('aria-invalid', 'true');
		await expect.element(blocks().getByText('Needs a fix')).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it('changes rows and seats, keeping what the row cannot have out', async () => {
		render(BlockEditor, props(bigRoom));
		const seats = page.getByRole('textbox', { name: 'Seats per row' });
		await userEvent.clear(seats);
		await userEvent.type(seats, '40{Enter}');
		await userEvent.tab();
		await expect
			.element(page.getByText('2,000 seats', { exact: false }).first())
			.not.toBeInTheDocument();
		await expect.element(blocks().getByText('20 rows · 800 seats')).toBeVisible();
		const rows = page.getByRole('textbox', { name: 'Rows' });
		await userEvent.clear(rows);
		await userEvent.type(rows, '22');
		await userEvent.tab();
		await expect.element(blocks().getByText('22 rows · 880 seats')).toBeVisible();
	});

	it('stays quick while typing in a 2,000-seat room (INP ≤ 200 ms)', async () => {
		const durations: number[] = [];
		const observer = new PerformanceObserver((list) => {
			for (const e of list.getEntries()) durations.push(e.duration);
		});
		observer.observe({
			type: 'event',
			buffered: false,
			durationThreshold: 16
		} as PerformanceObserverInit);
		render(BlockEditor, { layout: bigRoom, locale: 'en' });
		await expect.element(page.getByRole('grid', { name: 'Sala: seat map' })).toBeInTheDocument();
		const name = page.getByRole('textbox', { name: 'Block name' });
		await userEvent.click(name);
		const timed: number[] = [];
		// A person's pace: the preview (2,000 seats redrawn) runs between keys, as it would for them,
		// so a slow redraw shows up as delay on the next key.
		for (const key of ' Principal') {
			const t0 = performance.now();
			await userEvent.keyboard(key);
			await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
			timed.push(performance.now() - t0);
			await new Promise((r) => setTimeout(r, 150));
		}
		await new Promise((r) => setTimeout(r, 300));
		observer.disconnect();
		await expect.element(name).toHaveValue('Sala Principal');
		const worst = Math.max(0, ...durations);
		console.info(
			`INP probe, 2,000 seats: event timing worst ${Math.round(worst)} ms (${durations.length} slow entries); key to frame worst ${Math.round(Math.max(...timed))} ms`
		);
		expect(worst).toBeLessThanOrEqual(200);
		expect(Math.max(...timed)).toBeLessThanOrEqual(200);
	});
});
