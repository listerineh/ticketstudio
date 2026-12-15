import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '#lib/test/axe.js';
import ShareLink from './ShareLink.svelte';

const url = 'https://ticketstudio.test/events/sample-band-live';
const props = { url, title: 'Sample band live' };

// The browser's clipboard and share sheet, replaced per test.
function stub(name: 'clipboard' | 'share', value: unknown) {
	Object.defineProperty(navigator, name, { value, configurable: true });
}

afterEach(() => {
	stub('clipboard', undefined);
	stub('share', undefined);
});

describe('ShareLink (D4)', () => {
	it('shows the address as text, and Copy link copies it and says so', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		stub('clipboard', { writeText });
		const { container } = render(ShareLink, props);
		await expect.element(page.getByText(url)).toBeVisible();
		await page.getByRole('button', { name: 'Copy link' }).click();
		expect(writeText).toHaveBeenCalledWith(url);
		await expect.element(page.getByRole('status')).toHaveTextContent('Link copied');
		await expectNoAxeViolations(container);
	});

	it('a refused copy says to copy it by hand', async () => {
		stub('clipboard', { writeText: vi.fn().mockRejectedValue(new Error('denied')) });
		render(ShareLink, props);
		await page.getByRole('button', { name: 'Copy link' }).click();
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent("We couldn't copy the link. Select it and copy it yourself.");
	});

	it('Share… opens the system sheet with the title and address; closing it says nothing', async () => {
		const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
		stub('share', share);
		render(ShareLink, props);
		await page.getByRole('button', { name: 'Share…' }).click();
		expect(share).toHaveBeenCalledWith({ title: 'Sample band live', url });
		await expect.element(page.getByRole('status')).toHaveTextContent('');
	});

	it('without a clipboard or a sheet, only the address is there', async () => {
		render(ShareLink, props);
		await expect.element(page.getByText(url)).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});
});
