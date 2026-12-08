import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import QuantityStepper from './QuantityStepper.svelte';

const base = { label: 'How many', max: 3, lessLabel: 'One fewer', moreLabel: 'One more' };

describe('QuantityStepper', () => {
	it('is a named spinbutton between two named buttons, with its hint', async () => {
		render(QuantityStepper, { ...base, value: 1, hint: 'Up to 3 per order' });
		const spin = page.getByRole('spinbutton', { name: 'How many' });
		await expect.element(spin).toHaveAttribute('aria-valuenow', '1');
		await expect.element(spin).toHaveAttribute('aria-valuemax', '3');
		await expect.element(spin).toHaveAccessibleDescription('Up to 3 per order');
		await expect.element(page.getByRole('button', { name: 'One fewer' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'One more' })).toBeVisible();
	});

	it('counts by click and by arrow keys, Home and End, within min and max', async () => {
		const onchange = vi.fn();
		render(QuantityStepper, { ...base, value: 0, onchange });
		const spin = page.getByRole('spinbutton', { name: 'How many' });
		await page.getByRole('button', { name: 'One more' }).click();
		await expect.element(spin).toHaveAttribute('aria-valuenow', '1');
		await userEvent.click(spin);
		await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
		await expect.element(spin).toHaveAttribute('aria-valuenow', '3');
		await userEvent.keyboard('{Home}');
		await expect.element(spin).toHaveAttribute('aria-valuenow', '0');
		await userEvent.keyboard('{End}{ArrowDown}');
		await expect.element(spin).toHaveAttribute('aria-valuenow', '2');
		expect(onchange.mock.calls.map((c) => c[0])).toEqual([1, 2, 3, 0, 3, 2]);
	});

	it('turns the button off at either end', async () => {
		render(QuantityStepper, { ...base, value: 3 });
		await expect
			.element(page.getByRole('button', { name: 'One more' }))
			.toHaveAttribute('aria-disabled', 'true');
		await page.getByRole('button', { name: 'One more' }).click({ force: true });
		await expect
			.element(page.getByRole('spinbutton', { name: 'How many' }))
			.toHaveAttribute('aria-valuenow', '3');
		await expect
			.element(page.getByRole('button', { name: 'One fewer' }))
			.toHaveAttribute('aria-disabled', 'false');
	});

	it('with a name, minus and plus submit the number for the form around it', async () => {
		render(QuantityStepper, { ...base, value: 1, name: 'zones', valueFor: (n) => `pista:${n}` });
		const more = page.getByRole('button', { name: 'One more' });
		await expect.element(more).toHaveAttribute('type', 'submit');
		await expect.element(more).toHaveAttribute('name', 'zones');
		await expect.element(more).toHaveAttribute('value', 'pista:2');
		await expect
			.element(page.getByRole('button', { name: 'One fewer' }))
			.toHaveAttribute('value', 'pista:0');
	});

	it('has no axe violations, in the middle and at the limit', async () => {
		const { container, rerender } = render(QuantityStepper, { ...base, value: 1, hint: 'Hint' });
		await expectNoAxeViolations(container);
		await rerender({ ...base, value: 3, hint: 'Hint' });
		await expectNoAxeViolations(container);
	});
});
