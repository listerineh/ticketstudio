import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import Checkbox from './Checkbox.svelte';

const label = 'I understand that the layout and prices lock';

describe('Checkbox', () => {
	it('is a named checkbox that Space and a click on its label toggle', async () => {
		render(Checkbox, { label, name: 'confirm' });
		const box = page.getByRole('checkbox', { name: label });
		await expect.element(box).not.toBeChecked();
		await page.getByText(label).click();
		await expect.element(box).toBeChecked();
		await userEvent.keyboard(' ');
		await expect.element(box).not.toBeChecked();
	});

	it('says its error and hint, and is marked invalid', async () => {
		render(Checkbox, { label, name: 'confirm', hint: 'Details stay editable.', error: 'Tick it.' });
		const box = page.getByRole('checkbox', { name: label });
		await expect.element(box).toHaveAttribute('aria-invalid', 'true');
		await expect.element(box).toHaveAccessibleDescription('Details stay editable. Tick it.');
	});

	it('posts its value under its name only when checked', async () => {
		render(Checkbox, { label, name: 'confirm', checked: true });
		const input = (await page.getByRole('checkbox').element()) as HTMLInputElement;
		const form = document.createElement('form');
		document.body.append(form);
		form.append(input.closest('div')!);
		expect(new FormData(form).get('confirm')).toBe('on');
		input.checked = false;
		expect(new FormData(form).get('confirm')).toBeNull();
	});

	it('has no axe violations, checked or with an error', async () => {
		const { container } = render(Checkbox, {
			label,
			name: 'confirm',
			checked: true,
			error: 'Tick it.'
		});
		await expectNoAxeViolations(container);
	});
});
