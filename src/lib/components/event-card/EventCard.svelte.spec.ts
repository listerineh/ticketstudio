import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import EventCard from './EventCard.svelte';

const event = {
	name: 'Sample band live (sample data)',
	venue: 'Sample theatre',
	city: 'Cuenca',
	startsAt: '2027-03-07T01:30:00.000Z',
	currency: 'USD',
	fromCents: 1500
};

describe('EventCard', () => {
	it('is one link, named by the show, with date, venue and price as text', async () => {
		const { container } = render(EventCard, {
			event,
			href: '/events/sample-band-live',
			locale: 'en',
			fromLabel: (p: string) => `From ${p}`
		});
		const link = page.getByRole('link');
		await expect.element(link).toHaveAccessibleName('Sample band live (sample data)');
		await expect.element(link).toHaveAttribute('href', '/events/sample-band-live');
		expect(container.querySelectorAll('a')).toHaveLength(1);
		await expect.element(page.getByText('Sample theatre · Cuenca')).toBeVisible();
		await expect.element(page.getByText('From $15')).toBeVisible();
		await expect.element(page.getByText('Sat, Mar 6, 20:30')).toBeVisible();
		await expectNoAxeViolations(container);
	});
});

describe('EventCard in near mode', () => {
	it('says how far it is, as text after the venue', async () => {
		const { container } = render(EventCard, {
			event,
			href: '/events/sample-band-live',
			locale: 'en',
			fromLabel: (p: string) => `From ${p}`,
			distance: 'About 3.2 km away'
		});
		await expect.element(page.getByText('About 3.2 km away')).toBeVisible();
		await expectNoAxeViolations(container);
	});
});
