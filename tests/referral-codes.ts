import { type Page, expect } from '@playwright/test';
import { gatewayClient } from '../scripts/sample-gateway.js';
import { MIXED_EVENT_ID } from '../src/mocks/sample-events.js';
import { ORGANIZER, REAL, logIn } from './accounts.js';
import { EVENT_SLUG } from './sample-event.js';

// The organizer's referral codes for the sample event, made in the Studio as a business would
// (F5 slices b and c). Shared by the link's and the checkout's e2e.
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';

export async function eventId(): Promise<string> {
	if (!REAL) return MIXED_EVENT_ID;
	const found = await gatewayClient(GATEWAY)(`/v1/events/slug/${EVENT_SLUG}`);
	if (found.status !== 200) throw new Error(`sample event: ${found.status}`);
	return found.body.id;
}

const referrals = async (page: Page) => {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER);
	await expect(page).toHaveURL(/\/studio$/);
	await page.goto(`/studio/events/${await eventId()}/referrals`);
};

/** The organizer makes a code for the sample event, with a percentage off when given. */
export async function makeCode(
	page: Page,
	label: string,
	off = false,
	percent?: number
): Promise<string> {
	await referrals(page);
	await page.getByLabel(/^Who it is for/).fill(label);
	const field = page.getByRole('textbox', { name: 'Code', exact: true });
	await expect(field).not.toHaveValue('');
	const code = await field.inputValue();
	if (percent !== undefined) {
		await page.getByRole('radio', { name: 'A percentage' }).check();
		await page.getByLabel(/^Percentage off/).fill(String(percent));
	}
	await page.getByRole('button', { name: 'Create the code' }).click();
	const row = page.locator(`[data-code="${code}"]`).filter({ visible: true });
	await expect(row).toBeVisible();
	if (off) await turnOff(page, code);
	return code;
}

/** Turns a code off from the list it is on. */
export async function turnOff(page: Page, code: string) {
	if (!page.url().includes('/referrals')) await referrals(page);
	const row = page.locator(`[data-code="${code}"]`).filter({ visible: true });
	await row.getByRole('button', { name: `Turn off ${code}` }).click();
	await expect(row.getByRole('button', { name: `Turn on ${code}` })).toBeVisible();
}
