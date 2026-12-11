import { beforeEach, describe, expect, it } from 'vitest';
import { EventInput } from '#lib/api/schemas.js';
import { sample } from './fixtures.js';
import {
	DRAFT_EVENT_ID,
	businessEvents,
	createEvent,
	draftOf,
	patchDraft,
	publicEvent,
	publicEventBySlug,
	publicEvents,
	publishEvent,
	resetCatalog
} from './catalog.js';
import { MIXED_EVENT_ID } from './venues.js';

beforeEach(() => resetCatalog());

const BIZ = sample.business.id;
const member = { userId: 'member-1', businessId: BIZ };
const rival = { userId: 'member-2', businessId: 'biz-rival' };
const input = (slug: string) =>
	EventInput.parse({
		slug,
		name: 'Spec show',
		venue: { name: 'Hall', city: 'Quito' },
		startsAt: '2027-05-01T20:00:00-05:00',
		currency: 'USD',
		seatMap: {
			blocks: [
				{
					kind: 'seated',
					id: 'a',
					name: 'A',
					priceCents: 1000,
					rows: [{ label: 'A', seats: 5, removed: [3] }]
				},
				{ kind: 'standing', id: 'b', name: 'B', priceCents: 500, capacity: 10 }
			]
		},
		limits: { maxPerOrder: 4 }
	});

describe('public reads (C1, owner 2026-12-09)', () => {
	it('see published events only: a draft is not listed and not found', () => {
		expect(publicEvents().map((e) => e.status)).not.toContain('draft');
		expect(publicEvent(DRAFT_EVENT_ID)).toBeUndefined();
		expect(publicEventBySlug('sample-draft-night')).toBeUndefined();
		expect(publicEvent(MIXED_EVENT_ID)?.slug).toBe('sample-band-live');
	});
});

describe('writes, by the owning business', () => {
	it('a member creates a draft for its business, with the places it has on sale', () => {
		const created = createEvent(input('spec-show'), member);
		expect(created.ok && created.event).toMatchObject({
			status: 'draft',
			capacity: 14,
			createdBy: 'member-1'
		});
		expect(created.ok && 'businessId' in created.event).toBe(false);
	});

	it('creating needs a business, and a slug is taken once', () => {
		expect(createEvent(input('no-biz'), { userId: 'u' })).toMatchObject({ ok: false, status: 403 });
		createEvent(input('twice'), member);
		expect(createEvent(input('twice'), member)).toMatchObject({ ok: false, status: 409 });
	});

	it('only the owning business publishes, once; then the public sees it', () => {
		const created = createEvent(input('to-publish'), member);
		const id = created.ok ? created.event.id : '';
		expect(publishEvent(id, rival)).toMatchObject({ ok: false, status: 403 });
		expect(publishEvent(id, { userId: 'member-1' })).toMatchObject({ ok: false, status: 403 });
		expect(publicEvent(id)).toBeUndefined();
		expect(publishEvent(id, { userId: 'colleague', businessId: BIZ })).toMatchObject({ ok: true });
		expect(publicEvent(id)?.status).toBe('published');
		expect(publishEvent(id, member)).toMatchObject({ ok: false, status: 409 });
		expect(publishEvent('missing', member)).toMatchObject({ ok: false, status: 404 });
	});
});

describe('the business list (C11)', () => {
	it('has my business’s events in every status, newest first', () => {
		const page = businessEvents(BIZ, 20, null);
		expect(page?.items[0].id).toBe(DRAFT_EVENT_ID);
		expect(page?.items.map((e) => e.status)).toEqual([
			'draft',
			'published',
			'published',
			'published'
		]);
		expect(page?.nextCursor).toBeNull();
	});

	it('pages by the cursor, and an event created between pages neither repeats nor skips one', () => {
		const one = businessEvents(BIZ, 2, null);
		expect(one?.items).toHaveLength(2);
		const created = createEvent(input('between-pages'), member);
		const newId = created.ok ? created.event.id : '';
		// The new event is the newest: it heads page one from now on, not page two.
		const two = businessEvents(BIZ, 2, one!.nextCursor);
		expect(two?.nextCursor).toBeNull();
		const seen = [...one!.items, ...two!.items].map((e) => e.id);
		expect(new Set(seen).size).toBe(4);
		expect(seen).not.toContain(newId);
		expect(businessEvents(BIZ, 1, null)?.items[0].id).toBe(newId);
	});

	it('another business sees none of them, and a cursor that is not ours is refused', () => {
		expect(businessEvents('biz-rival', 20, null)).toEqual({ items: [], nextCursor: null });
		const created = createEvent(input('rival-show'), rival);
		expect(businessEvents('biz-rival', 20, null)?.items.map((e) => e.id)).toEqual([
			created.ok ? created.event.id : ''
		]);
		expect(businessEvents(BIZ, 20, null)?.items.map((e) => e.slug)).not.toContain('rival-show');
		expect(businessEvents(BIZ, 20, 'not-a-cursor')).toBeNull();
	});
});

describe('drafts (C11, slice d)', () => {
	const details = (slug: string) => ({
		slug,
		name: 'Half-made show',
		startsAt: '2027-05-01T20:00:00-05:00',
		currency: 'USD'
	});
	const draft = () => {
		const created = createEvent(details(`draft-${crypto.randomUUID().slice(0, 8)}`), member);
		if (!created.ok) throw new Error('draft');
		return created.event;
	};
	const full = input('whole');

	it('a draft holds only its details, at version 1, with no capacity yet', () => {
		const event = draft();
		expect(event).toMatchObject({ status: 'draft', version: 1, capacity: 0 });
		expect(event.seatMap).toBeUndefined();
		expect(publicEvent(event.id)).toBeUndefined();
		expect(draftOf(event.id, BIZ)).toEqual(event);
	});

	it('another business never reads or changes it: 404, as if it were not there', () => {
		const event = draft();
		expect(draftOf(event.id, 'biz-rival')).toBeUndefined();
		expect(patchDraft(event.id, { version: 1, name: 'Mine now' }, 'biz-rival')).toMatchObject({
			ok: false,
			status: 404
		});
		expect(draftOf(event.id, BIZ)?.name).toBe('Half-made show');
	});

	it('a patch changes only what it names, bumps the version, and null removes the description', () => {
		const event = draft();
		const one = patchDraft(event.id, { version: 1, description: 'Bring a coat.' }, BIZ);
		expect(one).toMatchObject({ ok: true, event: { version: 2, description: 'Bring a coat.' } });
		const two = patchDraft(event.id, { version: 2, seatMap: full.seatMap, venue: full.venue }, BIZ);
		if (!two.ok) throw new Error('patch');
		expect(two.event).toMatchObject({ version: 3, capacity: 14, name: 'Half-made show' });
		expect(two.event.description).toBe('Bring a coat.');
		const three = patchDraft(event.id, { version: 3, description: null }, BIZ);
		expect(three.ok && 'description' in three.event).toBe(false);
	});

	it('a stale version is a version conflict, and changes nothing', () => {
		const event = draft();
		patchDraft(event.id, { version: 1, name: 'First' }, BIZ);
		expect(patchDraft(event.id, { version: 1, name: 'Second' }, BIZ)).toMatchObject({
			ok: false,
			status: 409,
			code: 'version_conflict'
		});
		expect(draftOf(event.id, BIZ)).toMatchObject({ name: 'First', version: 2 });
	});

	it('publish names each missing part, then goes through once nothing is missing', () => {
		const event = draft();
		const missing = (id: string) => {
			const r = publishEvent(id, member);
			return !r.ok && r.status === 422 ? r.missing : r;
		};
		expect(missing(event.id)).toEqual(['venue', 'seatMap', 'limits']);
		const unpriced = {
			blocks: [{ kind: 'standing' as const, id: 'pit', name: 'Pit', capacity: 50 }]
		};
		patchDraft(event.id, { version: 1, venue: full.venue, seatMap: unpriced }, BIZ);
		expect(missing(event.id)).toEqual(['prices', 'limits']);
		patchDraft(event.id, { version: 2, seatMap: full.seatMap }, BIZ);
		expect(missing(event.id)).toEqual(['limits']);
		patchDraft(event.id, { version: 3, limits: { onePerAccount: true } }, BIZ);
		expect(publishEvent(event.id, member)).toMatchObject({
			ok: true,
			event: { status: 'published' }
		});
		expect(publicEvent(event.id)).toMatchObject({ capacity: 14 });
		expect(publicEvent(event.id)).not.toHaveProperty('version');
	});

	it('once published, the details still change at its version; the layout, venue and limits do not (e1)', () => {
		const created = createEvent(input('published-then-patched'), member);
		if (!created.ok) throw new Error('create');
		const id = created.event.id;
		publishEvent(id, member);
		const version = draftOf(id, BIZ)!.version;
		expect(
			patchDraft(id, { version, name: 'Renamed', description: 'Doors at 19:00.' }, BIZ)
		).toMatchObject({
			ok: true,
			event: { status: 'published', name: 'Renamed', version: version + 1 }
		});
		expect(publicEvent(id)).toMatchObject({ name: 'Renamed' });
		for (const fields of [
			{ seatMap: created.event.seatMap },
			{ venue: created.event.venue },
			{ limits: { maxPerOrder: 2 } },
			{ name: 'Sneaky', seatMap: created.event.seatMap }
		])
			expect(patchDraft(id, { version: version + 1, ...fields }, BIZ)).toMatchObject({
				ok: false,
				status: 409,
				code: 'event_not_draft'
			});
		expect(patchDraft(id, { version, name: 'Late' }, BIZ)).toMatchObject({
			code: 'version_conflict'
		});
	});
});
