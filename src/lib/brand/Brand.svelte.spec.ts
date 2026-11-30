import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import { Logo, Mark } from './index.js';

describe('Mark', () => {
	it('is decorative without a label', async () => {
		const { container } = render(Mark);
		expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
		await expectNoAxeViolations(container);
	});

	it('is an image named by its label', async () => {
		render(Mark, { label: 'TicketStudio' });
		await expect.element(page.getByRole('img', { name: 'TicketStudio' })).toBeVisible();
	});

	it('gives every instance its own mask, so two marks on a page never share one', () => {
		const { container } = render(Mark);
		render(Mark, { tone: 'mono' });
		const ids = [...document.querySelectorAll('mask')].map((m) => m.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(container.querySelector('mask')).not.toBeNull();
	});

	it('draws the mono mark in the surrounding text colour', () => {
		const { container } = render(Mark, { tone: 'mono' });
		expect(container.querySelector('[fill="currentColor"]')).not.toBeNull();
	});
});

describe('Logo', () => {
	it('reads as the brand name, with the endorsement as text', async () => {
		const { container } = render(Logo, { endorsement: 'Powered by ticketmesh' });
		await expect.element(page.getByText('TicketStudio')).toBeVisible();
		await expect.element(page.getByText('Powered by ticketmesh')).toBeVisible();
		await expectNoAxeViolations(container);
	});
});
