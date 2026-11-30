import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import Button from './Button.svelte';

const label = (text: string) => createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));

describe('Button', () => {
	it('is pressed by mouse, Enter and Space', async () => {
		const onclick = vi.fn();
		render(Button, { children: label('Choose seats'), onclick });
		const button = page.getByRole('button', { name: 'Choose seats' });

		await button.click();
		await userEvent.keyboard('{Enter}');
		await userEvent.keyboard(' ');
		expect(onclick).toHaveBeenCalledTimes(3);
	});

	it('defaults to type="button" so it never submits a form by accident', async () => {
		render(Button, { children: label('Release seats') });
		await expect.element(page.getByRole('button')).toHaveAttribute('type', 'button');
	});

	it('while loading, announces the wait, keeps its width and refuses a second press', async () => {
		const onclick = vi.fn();
		const { rerender } = render(Button, { children: label('Holding seats'), onclick });
		const button = page.getByRole('button', { name: 'Holding seats' });
		const before = (await button.element()).getBoundingClientRect().width;

		await rerender({ loading: true });
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		await expect.element(button).toBeDisabled();
		expect((await button.element()).getBoundingClientRect().width).toBeGreaterThanOrEqual(before);
		((await button.element()) as HTMLButtonElement).click();
		expect(onclick).not.toHaveBeenCalled();
	});

	it('with href it is a real link', async () => {
		render(Button, { children: label('See the event'), href: '/events/sample' });
		await expect
			.element(page.getByRole('link', { name: 'See the event' }))
			.toHaveAttribute('href', '/events/sample');
	});

	it.each(['action', 'band', 'outline', 'ghost'] as const)(
		'%s has no axe violations',
		async (variant) => {
			const { container } = render(Button, { children: label('Choose seats'), variant });
			await expectNoAxeViolations(container);
		}
	);
});
