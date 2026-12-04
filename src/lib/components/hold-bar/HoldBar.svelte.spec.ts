import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import HoldBar from './HoldBar.svelte';

const MIN = 60_000;
const props = (serverNow: number, expiresIn: number) => ({
	holdId: '00000000-0000-4000-8000-0000000000a1',
	expiresAt: new Date(serverNow + expiresIn).toISOString(),
	serverNow,
	seats: 'Platea A-2, Platea A-3',
	seatIds: ['platea-A-2', 'platea-A-3'],
	total: '$70',
	releaseAction: '/events/sample-band-live/platea?/release'
});

describe('HoldBar', () => {
	it('shows what is held, the total, the time left and Release, accessibly', async () => {
		const { container } = render(HoldBar, props(Date.now(), 10 * MIN));
		await expect.element(page.getByText('Held for you')).toBeVisible();
		await expect.element(page.getByText('Platea A-2, Platea A-3 · $70')).toBeVisible();
		await expect
			.element(page.getByRole('timer', { name: 'Time left on your hold' }))
			.toHaveTextContent(/^(10:00|9:59) left$/);
		await expect.element(page.getByRole('button', { name: 'Release' })).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it('counts on the server’s clock when the browser’s is 3 minutes off', async () => {
		// The server read the hold "3 minutes ago" by this browser's clock: a browser 3 minutes
		// fast. Its own clock would say 7:00 left; the server's says 10:00.
		render(HoldBar, props(Date.now() - 3 * MIN, 10 * MIN));
		await expect.element(page.getByRole('timer')).toHaveTextContent(/^(10:00|9:59|9:58) left$/);
	});

	it('says the last minute once, outside the timer', async () => {
		render(HoldBar, props(Date.now(), 45_000));
		await expect.element(page.getByText('Less than a minute left on your hold.')).toBeVisible();
	});

	it('leads to checkout with Pay while time is left, and drops it at zero', async () => {
		const { rerender } = render(HoldBar, {
			...props(Date.now(), 10 * MIN),
			payHref: '/checkout/00000000-0000-4000-8000-0000000000a1'
		});
		await expect
			.element(page.getByRole('link', { name: 'Pay' }))
			.toHaveAttribute('href', '/checkout/00000000-0000-4000-8000-0000000000a1');
		await rerender({ expiresAt: new Date(Date.now() - 1000).toISOString() });
		await expect.element(page.getByRole('link', { name: 'Pay' })).not.toBeInTheDocument();
	});

	it('calls onexpire once, a moment after zero', async () => {
		const onexpire = vi.fn();
		render(HoldBar, { ...props(Date.now(), 500), onexpire });
		await expect.element(page.getByRole('timer'), { timeout: 3000 }).toHaveTextContent('0:00 left');
		await vi.waitFor(() => expect(onexpire).toHaveBeenCalledTimes(1), { timeout: 3000 });
		await new Promise((r) => setTimeout(r, 1500));
		expect(onexpire).toHaveBeenCalledTimes(1);
	});
});
