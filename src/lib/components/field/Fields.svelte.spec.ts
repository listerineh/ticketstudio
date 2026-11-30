import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import FieldFixture from './fixtures/FieldFixture.svelte';

const zones = [
	{ value: 'platea', label: 'Platea · $65' },
	{ value: 'balcon', label: 'Balcón · $45' },
	{ value: 'palco', label: 'Palco · sold out', disabled: true }
];

describe('Field with a text input', () => {
	it('labels the input and describes it with the hint', async () => {
		render(FieldFixture, { label: 'Email', hint: 'We send your tickets here.' });
		const input = page.getByLabelText('Email');
		await expect.element(input).toBeVisible();
		await expect.element(input).toHaveAccessibleDescription('We send your tickets here.');
	});

	it('an error marks the input invalid and is read with it', async () => {
		const { container } = render(FieldFixture, {
			label: 'Email',
			error: 'Enter a full email, like ana@example.com.'
		});
		const input = page.getByLabelText('Email');
		await expect.element(input).toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(input)
			.toHaveAccessibleDescription('Enter a full email, like ana@example.com.');
		await expectNoAxeViolations(container);
	});

	it('required reaches the input', async () => {
		render(FieldFixture, { label: 'Email', required: true });
		await expect.element(page.getByLabelText('Email')).toBeRequired();
	});
});

describe('PasswordInput', () => {
	it('reveals and hides the password, saying which it does', async () => {
		const { container } = render(FieldFixture, {
			kind: 'password',
			label: 'Password',
			value: 'secret-pass'
		});
		const input = page.getByLabelText('Password', { exact: true });
		const toggle = page.getByRole('button', { name: 'Show password' });

		await expect.element(input).toHaveAttribute('type', 'password');
		await toggle.click();
		await expect.element(input).toHaveAttribute('type', 'text');
		await expect
			.element(page.getByRole('button', { name: 'Hide password' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expectNoAxeViolations(container);
	});
});

describe('Select', () => {
	it('is labelled by the field and works from the keyboard alone', async () => {
		render(FieldFixture, { kind: 'select', label: 'Zone', options: zones });
		const trigger = page.getByRole('combobox', { name: 'Zone' });
		await expect.element(trigger).toHaveTextContent('Choose a zone');

		((await trigger.element()) as HTMLElement).focus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('listbox')).toBeVisible();
		await userEvent.keyboard('{ArrowDown}');
		await userEvent.keyboard('{Enter}');
		await expect.element(trigger).toHaveTextContent('Balcón · $45');
	});

	it('a disabled option cannot be chosen', async () => {
		render(FieldFixture, { kind: 'select', label: 'Zone', options: zones });
		await page.getByRole('combobox', { name: 'Zone' }).click();
		await expect
			.element(page.getByRole('option', { name: 'Palco · sold out' }))
			.toHaveAttribute('aria-disabled', 'true');
	});

	it('has no axe violations when closed', async () => {
		const { container } = render(FieldFixture, { kind: 'select', label: 'Zone', options: zones });
		await expectNoAxeViolations(container);
	});
});
