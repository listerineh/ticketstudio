import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import { ErrorState } from './error-state/index.js';
import { Skeleton } from './skeleton/index.js';
import DialogFixture from './feedback-fixtures/DialogFixture.svelte';
import ToastFixture from './feedback-fixtures/ToastFixture.svelte';

describe('Toaster', () => {
	it('announces a confirmation politely and never takes focus', async () => {
		render(ToastFixture);
		const trigger = page.getByRole('button', { name: 'Show a confirmation' });
		await trigger.click();
		await expect.element(page.getByRole('status').getByText('Seats held')).toBeVisible();
		await expect.element(trigger).toHaveFocus();
	});

	it('puts an error in the assertive region, and it stays until dismissed', async () => {
		const { container } = render(ToastFixture, { duration: 50 });
		await page.getByRole('button', { name: 'Show an error' }).click();
		const toast = page.getByRole('alert').getByText('Someone took seat C5');
		await expect.element(toast).toBeVisible();
		await new Promise((r) => setTimeout(r, 120));
		await expect.element(toast).toBeVisible();
		await expectNoAxeViolations(container);
		await page.getByRole('button', { name: 'Dismiss' }).click();
		await expect.element(toast).not.toBeInTheDocument();
	});

	it('a confirmation goes away by itself', async () => {
		render(ToastFixture, { duration: 50 });
		await page.getByRole('button', { name: 'Show a confirmation' }).click();
		await expect.element(page.getByText('Seats held')).not.toBeInTheDocument();
	});
});

describe.each(['center', 'bottom'] as const)('Dialog (%s)', (side) => {
	it('opens named, traps focus, closes on Escape and gives focus back', async () => {
		render(DialogFixture, { side });
		const trigger = page.getByRole('button', { name: 'Release seats' });
		await trigger.click();

		const dialog = page.getByRole('dialog', { name: 'Release your seats?' });
		await expect.element(dialog).toBeVisible();
		await expect
			.element(dialog)
			.toHaveAccessibleDescription('Row C, seats 4 and 5 go back on sale for everyone.');
		expect((await dialog.element()).contains(document.activeElement)).toBe(true);
		await expectNoAxeViolations(await dialog.element());
		// No landmark of its own: on a page, a <header> here is a second banner (F6 b5's axe run).
		expect((await dialog.element()).querySelector('header, footer, [role="banner"]')).toBeNull();

		await userEvent.keyboard('{Escape}');
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(trigger).toHaveFocus();
	});
});

describe('Skeleton', () => {
	it('says what is loading and hides its bars from assistive tech', async () => {
		const { container } = render(Skeleton, { label: 'Loading events', lines: 3 });
		await expect.element(page.getByRole('status')).toHaveTextContent('Loading events');
		expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
	});
});

describe('ErrorState', () => {
	it('is announced, retries, and shows the retry in progress', async () => {
		const onretry = vi.fn();
		const { container, rerender } = render(ErrorState, {
			title: 'The box office is not answering',
			message: 'We could not load the seats.',
			retryLabel: 'Try again',
			onretry
		});
		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('The box office is not answering');
		await page.getByRole('button', { name: 'Try again' }).click();
		expect(onretry).toHaveBeenCalledOnce();
		await expectNoAxeViolations(container);

		await rerender({ retrying: true });
		await expect
			.element(page.getByRole('button', { name: 'Try again' }))
			.toHaveAttribute('aria-busy', 'true');
	});
});
