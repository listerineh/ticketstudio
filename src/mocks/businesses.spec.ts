import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { admin, createBusiness, listBusinesses, quietMember, resetAccounts } from './accounts.js';
import { GATEWAY } from './handlers.js';
import { mockGateway } from './node.js';
import { BUSINESS_ID } from './fixtures.js';

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => resetAccounts());
afterAll(() => mockGateway.close());

async function tokenOf(account: { email: string; password: string }) {
	const res = await fetch(`${GATEWAY}/v1/auth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(account)
	});
	return ((await res.json()) as { access_token: string }).access_token;
}

const list = (token: string | null, query = '') =>
	fetch(`${GATEWAY}/v1/admin/businesses${query}`, {
		headers: token ? { authorization: `Bearer ${token}` } : {}
	});

describe('C20 in the mock: every business, the newest first', () => {
	it('lists the seeded businesses, the newest first, each with its first member', () => {
		const page = listBusinesses(20, null)!;
		expect(page.items.map((b) => b.createdAt)).toEqual([
			'2026-12-04T12:00:00Z',
			'2026-12-03T12:00:00Z',
			'2026-12-02T12:00:00Z',
			'2026-12-01T12:00:00Z'
		]);
		expect(page.items.at(-1)).toMatchObject({
			id: BUSINESS_ID,
			member: { email: 'organizer@sample.test' }
		});
		expect(page.nextCursor).toBeNull();
	});

	it('puts a business made now first, and pages without losing or repeating one', () => {
		const made = createBusiness(
			'New hall',
			{ email: 'hall@sample.test', password: 'pw-123456' },
			{ id: 'admin-1', email: admin.email }
		)!;
		const first = listBusinesses(2, null)!;
		expect(first.items[0]).toMatchObject({ id: made.id, member: { email: 'hall@sample.test' } });
		const seen = [...first.items];
		let cursor = first.nextCursor;
		while (cursor) {
			const next = listBusinesses(2, cursor)!;
			seen.push(...next.items);
			cursor = next.nextCursor;
		}
		expect(seen).toHaveLength(5);
		expect(new Set(seen.map((b) => b.id)).size).toBe(5);
	});

	it('refuses a cursor that is not one of ours', () => {
		expect(listBusinesses(2, 'nope')).toBeNull();
	});

	it('answers admins only, and checks the limit', async () => {
		expect((await list(null)).status).toBe(401);
		expect((await list(await tokenOf(quietMember))).status).toBe(403);
		const token = await tokenOf(admin);
		expect((await list(token, '?limit=0')).status).toBe(400);
		expect((await list(token, '?cursor=nope')).status).toBe(400);
		const ok = await list(token, '?limit=3');
		expect(ok.status).toBe(200);
		const body = (await ok.json()) as { items: unknown[]; nextCursor: string | null };
		expect(body.items).toHaveLength(3);
		expect(body.nextCursor).not.toBeNull();
	});
});
