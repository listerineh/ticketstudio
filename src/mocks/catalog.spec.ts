import { beforeEach, describe, expect, it } from 'vitest';
import { EventInput } from '#lib/api/schemas.js';
import { sample } from './fixtures.js';
import {
	DRAFT_EVENT_ID,
	PAST_EVENT_ID,
	businessEvents,
	citiesOnSale,
	createEvent,
	draftOf,
	eventsNear,
	metresBetween,
	patchDraft,
	publicEvent,
	publicEventBySlug,
	publicEvents,
	publishEvent,
	resetCatalog,
	upcomingEvents
} from './catalog.js';
import { LARGE_EVENT_ID, MIXED_EVENT_ID } from './venues.js';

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

	it('a pin set on a draft is published with it, then locked like the venue (C15)', () => {
		const pin = { lat: -0.21289, lng: -78.49428 };
		const created = createEvent(input('pinned-show'), member);
		if (!created.ok) throw new Error('create');
		const id = created.event.id;
		const venue = { name: 'Hall', city: 'Quito', coordinates: pin };
		expect(patchDraft(id, { version: 1, venue }, BIZ)).toMatchObject({
			ok: true,
			event: { version: 2, venue: { coordinates: pin } }
		});
		publishEvent(id, member);
		expect(publicEvent(id)?.venue).toEqual({ name: 'Hall', city: 'Quito', coordinates: pin });
		const moved = { ...venue, coordinates: { lat: -0.2, lng: -78.5 } };
		expect(patchDraft(id, { version: 3, venue: moved }, BIZ)).toMatchObject({
			status: 409,
			code: 'event_not_draft'
		});
		expect(publicEvent(id)?.venue.coordinates).toEqual(pin);
	});
});

describe('upcoming events by city (C12)', () => {
	const NOW = new Date('2026-12-11T12:00:00Z');
	const ids = (page: ReturnType<typeof upcomingEvents>) => page?.items.map((e) => e.id);

	it('lists every city’s upcoming events, soonest first, and not one that started hours ago', () => {
		expect(ids(upcomingEvents({ limit: 20 }, NOW))).toEqual([
			sample.event.id,
			MIXED_EVENT_ID,
			LARGE_EVENT_ID
		]);
		expect(ids(upcomingEvents({ limit: 20 }, NOW))).not.toContain(PAST_EVENT_ID);
		expect(publicEvent(PAST_EVENT_ID)?.status).toBe('published');
	});

	it('keeps an event for 3 hours after it starts', () => {
		const startsAt = Date.parse(sample.event.startsAt);
		const at = (hours: number) => new Date(startsAt + hours * 3_600_000);
		expect(ids(upcomingEvents({ limit: 20 }, at(2.9)))).toContain(sample.event.id);
		expect(ids(upcomingEvents({ limit: 20 }, at(3.1)))).not.toContain(sample.event.id);
	});

	it('takes an explicit `from` instead of the window', () => {
		const from = new Date('2027-03-01T00:00:00Z');
		expect(ids(upcomingEvents({ limit: 20, from }, NOW))).toEqual([MIXED_EVENT_ID, LARGE_EVENT_ID]);
	});

	it('lists one city by its key, whatever the spelling', () => {
		const shout = createEvent(
			{ ...input('shouted-city'), venue: { name: 'Hall', city: '  QUITO ' } },
			member
		);
		const id = shout.ok ? shout.event.id : '';
		expect(publishEvent(id, member, NOW).ok).toBe(true);
		expect(ids(upcomingEvents({ city: 'quito', limit: 20 }, NOW))).toEqual([sample.event.id, id]);
		expect(ids(upcomingEvents({ city: 'Cuenca', limit: 20 }, NOW))).toEqual([MIXED_EVENT_ID]);
		expect(ids(upcomingEvents({ city: 'Lima', limit: 20 }, NOW))).toEqual([]);
	});

	it('pages with a cursor within a city, and refuses a cursor that is not ours', () => {
		const one = upcomingEvents({ limit: 2 }, NOW);
		expect(one?.nextCursor).toEqual(expect.any(String));
		const two = upcomingEvents({ limit: 2, cursor: one!.nextCursor! }, NOW);
		expect([...ids(one)!, ...ids(two)!]).toEqual([sample.event.id, MIXED_EVENT_ID, LARGE_EVENT_ID]);
		expect(two?.nextCursor).toBeNull();
		expect(upcomingEvents({ limit: 2, cursor: 'not-a-cursor' }, NOW)).toBeNull();
	});

	it('never lists a draft', () => {
		expect(ids(upcomingEvents({ limit: 20 }, NOW))).not.toContain(DRAFT_EVENT_ID);
	});
});

describe('cities with events on sale (C13)', () => {
	const NOW = new Date('2026-12-11T12:00:00Z');

	it('counts each city’s upcoming published events, most first, then by name', () => {
		expect(citiesOnSale(NOW).items).toEqual([
			{ key: 'cuenca', name: 'Cuenca', events: 1, center: { lat: -2.89993, lng: -79.00453 } },
			{ key: 'guayaquil', name: 'Guayaquil', events: 1, center: { lat: -2.18961, lng: -79.88621 } },
			{ key: 'quito', name: 'Quito', events: 1, center: { lat: -0.21289, lng: -78.49428 } }
		]);
	});

	it('merges spellings under one key, named as its soonest event writes it', () => {
		const later = createEvent(
			{ ...input('quito-later'), venue: { name: 'Hall', city: 'QUITO' } },
			member
		);
		expect(publishEvent(later.ok ? later.event.id : '', member, NOW).ok).toBe(true);
		expect(citiesOnSale(NOW).items[0]).toEqual({
			key: 'quito',
			name: 'Quito',
			events: 2,
			center: { lat: -0.21289, lng: -78.49428 }
		});
	});

	it('centres a city on the mean of its events’ pins, to 5 decimals, leaving out the unpinned (C15)', () => {
		const pinned = (slug: string, coordinates: { lat: number; lng: number }) => {
			const made = createEvent(
				{ ...input(slug), venue: { name: 'Hall', city: 'Quito', coordinates } },
				member
			);
			expect(publishEvent(made.ok ? made.event.id : '', member, NOW).ok).toBe(true);
		};
		pinned('north', { lat: -0.1, lng: -78.4 });
		pinned('south', { lat: -0.200004, lng: -78.5 });
		expect(citiesOnSale(NOW).items[0]).toEqual({
			key: 'quito',
			name: 'Quito',
			events: 3,
			center: { lat: -0.17096, lng: -78.46476 }
		});
	});

	it('gives no centre to a city whose events have no pin', () => {
		const made = createEvent(
			{ ...input('loja-show'), venue: { name: 'Hall', city: 'Loja' } },
			member
		);
		expect(publishEvent(made.ok ? made.event.id : '', member, NOW).ok).toBe(true);
		const loja = citiesOnSale(NOW).items.find((c) => c.key === 'loja');
		expect(loja).toEqual({ key: 'loja', name: 'Loja', events: 1 });
	});

	it('leaves out a city whose events are all past', () => {
		const after = new Date('2027-03-10T00:00:00Z');
		expect(citiesOnSale(after).items.map((c) => c.key)).toEqual(['guayaquil']);
	});
});

describe('events near a point (C14, F4 slice c)', () => {
	const NOW = new Date('2026-12-11T12:00:00Z');
	const QUITO = { lat: -0.21289, lng: -78.49428 };
	/** Between Cuenca and Guayaquil: 35 km from Cuenca's sample theatre, 91 km from Guayaquil's hall. */
	const BETWEEN = { lat: -2.7, lng: -79.25 };
	const near = (point: { lat: number; lng: number }, radiusKm = 25, offset = 0) =>
		eventsNear({ point, radiusKm, offset }, NOW);

	it('measures great-circle metres as `$geoNear` does', () => {
		expect(metresBetween(QUITO, QUITO)).toBe(0);
		// One degree of latitude on a sphere of radius 6,378,100 m.
		expect(metresBetween({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBe(111_319);
	});

	it('lists the pinned events within the radius, nearest first, with their distance', () => {
		const page = near(BETWEEN, 100);
		expect(page.items.map((e) => e.id)).toEqual([MIXED_EVENT_ID, LARGE_EVENT_ID]);
		const [first, second] = page.items.map((e) => e.distanceMetres);
		expect(first).toBeLessThan(second);
		expect(first).toBe(metresBetween(BETWEEN, page.items[0].venue.coordinates!));
		expect(page.nextOffset).toBeUndefined();
		expect(page.items.map((e) => e.distanceMetres)).toEqual([35_217, 90_745]);
		expect(near(BETWEEN, 25).items).toEqual([]);
		expect(near(QUITO).items.map((e) => [e.id, e.distanceMetres])).toEqual([[sample.event.id, 0]]);
	});

	it('leaves out events without a pin, and ones that started over 3 hours ago', () => {
		const bare = createEvent(input('no-pin-show'), member);
		const id = bare.ok ? bare.event.id : '';
		expect(publishEvent(id, member, NOW).ok).toBe(true);
		expect(near(QUITO, 100).items.map((e) => e.id)).not.toContain(id);
		const later = new Date(Date.parse(sample.event.startsAt) + 3.1 * 3_600_000);
		expect(eventsNear({ point: QUITO, radiusKm: 25, offset: 0 }, later).items).toEqual([]);
	});

	it('pages 20 at a time by offset, over the 100 nearest at most', () => {
		for (let i = 1; i <= 110; i += 1) {
			const made = createEvent(
				{
					...input(`near-show-${i}`),
					venue: {
						name: 'Hall',
						city: 'Quito',
						coordinates: { lat: QUITO.lat, lng: QUITO.lng + i * 1e-4 }
					}
				},
				member
			);
			expect(made.ok && publishEvent(made.event.id, member, NOW).ok).toBe(true);
		}
		const pages = [0, 20, 40, 60, 80].map((offset) => near(QUITO, 25, offset));
		expect(pages.map((p) => p.items.length)).toEqual([20, 20, 20, 20, 20]);
		expect(pages.map((p) => p.nextOffset)).toEqual([20, 40, 60, 80, undefined]);
		const metres = pages.flatMap((p) => p.items.map((e) => e.distanceMetres));
		expect(metres).toEqual([...metres].sort((a, b) => a - b));
		expect(new Set(pages.flatMap((p) => p.items.map((e) => e.id))).size).toBe(100);
	});
});
