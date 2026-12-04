import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import RadioCards from './RadioCards.svelte';

const options = [
	{ value: 'tok_ok', label: 'Approved card', description: 'Pays at once.' },
	{ value: 'tok_declined', label: 'Declined card', description: 'Your seats stay held.' },
	{ value: 'tok_flaky', label: 'Unstable card' }
];

describe('RadioCards', () => {
	it('is one named group of radios, each named and described', async () => {
		render(RadioCards, { legend: 'Card', name: 'card', options, value: 'tok_ok' });
		await expect.element(page.getByRole('group', { name: 'Card' })).toBeVisible();
		const ok = page.getByRole('radio', { name: 'Approved card' });
		await expect.element(ok).toBeChecked();
		await expect.element(ok).toHaveAccessibleDescription('Pays at once.');
		expect(page.getByRole('radio').all()).toHaveLength(3);
	});

	it('chooses by click on the whole card and by arrow keys', async () => {
		render(RadioCards, { legend: 'Card', name: 'card', options, value: 'tok_ok' });
		await page.getByText('Your seats stay held.').click();
		await expect.element(page.getByRole('radio', { name: 'Declined card' })).toBeChecked();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('radio', { name: 'Unstable card' })).toBeChecked();
	});

	it('posts the chosen value under its name', async () => {
		render(RadioCards, { legend: 'Card', name: 'card', options, value: 'tok_flaky' });
		const input = (await page
			.getByRole('radio', { name: 'Unstable card' })
			.element()) as HTMLInputElement;
		const form = document.createElement('form');
		input.closest('fieldset')?.before(form);
		form.append(input.closest('fieldset')!);
		expect(new FormData(form).get('card')).toBe('tok_flaky');
	});

	it('a disabled option cannot be chosen', async () => {
		render(RadioCards, {
			legend: 'Card',
			name: 'card',
			options: [options[0], { ...options[1], disabled: true }],
			value: 'tok_ok'
		});
		await expect.element(page.getByRole('radio', { name: 'Declined card' })).toBeDisabled();
	});

	it('has no axe violations, chosen or not', async () => {
		const { container, rerender } = render(RadioCards, {
			legend: 'Card',
			name: 'card',
			options,
			value: '',
			hint: 'Sample cards: no real payment is made.'
		});
		await expectNoAxeViolations(container);
		await rerender({ value: 'tok_declined' });
		await expectNoAxeViolations(container);
	});
});
