import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
// The app's styles: the map needs its height to place the pin and find its middle.
import '../../../routes/layout.css';
import MapPin from './MapPin.svelte';

// No tiles: the tests never reach OpenStreetMap.
const props = (lat = '', lng = '') => ({ lat, lng, tiles: null });
const status = () => page.getByRole('status');
const field = (name: 'Latitude' | 'Longitude') => page.getByRole('textbox', { name });
const map = () => page.getByRole('application', { name: "Map of the venue's location" });

async function openMap() {
	await userEvent.click(page.getByRole('button', { name: 'Show the map' }));
	await expect.element(map()).toBeVisible();
	await expect.element(map()).not.toHaveAttribute('aria-busy');
	(map().element() as HTMLElement).focus();
}

describe('MapPin', () => {
	it('the typed fields are the location, and the map loads only when asked', async () => {
		render(MapPin, props('-0.2', '-78.5'));
		await expect.element(field('Latitude')).toHaveValue('-0.2');
		await expect.element(field('Longitude')).toHaveValue('-78.5');
		expect(document.querySelector('.leaflet-container')).toBeNull();
		await openMap();
		await expect.element(page.getByRole('img', { name: "The venue's pin" })).toBeInTheDocument();
	});

	it('the arrow keys move the pin about 10 m, 100 m with Shift, and each move is said', async () => {
		render(MapPin, props('-0.2', '-78.5'));
		await openMap();
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(status()).toHaveTextContent('Pin at -0.19991, -78.5.');
		await expect.element(field('Latitude')).toHaveValue('-0.19991');
		await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
		await expect.element(status()).toHaveTextContent('Pin at -0.19991, -78.4991.');
		await expect.element(field('Longitude')).toHaveValue('-78.4991');
		await expect.element(map()).toHaveFocus();
	});

	it('Enter drops the pin in the middle of the map; Remove takes it away', async () => {
		render(MapPin, props());
		await openMap();
		await expect
			.element(page.getByRole('button', { name: 'Remove the location' }))
			.not.toBeInTheDocument();
		await userEvent.keyboard('{Enter}');
		await expect.element(status()).toHaveTextContent('Pin at -1.5, -78.5.');
		await expect.element(page.getByRole('img', { name: "The venue's pin" })).toBeInTheDocument();
		await userEvent.click(page.getByRole('button', { name: 'Remove the location' }));
		await expect.element(status()).toHaveTextContent('Location removed.');
		await expect.element(field('Latitude')).toHaveValue('');
		await expect
			.element(page.getByRole('img', { name: "The venue's pin" }))
			.not.toBeInTheDocument();
	});

	it('a pin typed with the map open moves the pin on it', async () => {
		render(MapPin, props());
		await openMap();
		await userEvent.fill(field('Latitude'), '-2.9');
		await userEvent.fill(field('Longitude'), '-79');
		await expect.element(page.getByRole('img', { name: "The venue's pin" })).toBeInTheDocument();
	});

	it('marks the fields when the location was refused, and has no axe issues with the map open', async () => {
		const { container } = render(MapPin, {
			...props('-91', '0'),
			error: 'Give both or neither.'
		});
		await expect.element(field('Latitude')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(field('Longitude')).toHaveAttribute('aria-invalid', 'true');
		await openMap();
		await expectNoAxeViolations(container);
	});
});
