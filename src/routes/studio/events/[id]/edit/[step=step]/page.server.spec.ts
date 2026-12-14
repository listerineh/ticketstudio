import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY } from '../../../../../../mocks/handlers.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../../../mocks/node.js';
import { resetCatalog } from '../../../../../../mocks/catalog.js';
import {
	SAMPLE_VENUE_ID,
	resetVenues,
	sampleVenue
} from '../../../../../../mocks/venue-library.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load, actions } = await import('./+page.server.js');
// MSW patches fetch on listen: call it late, not the one there at import.
const gateway = createGateway({
	baseUrl: GATEWAY,
	fetch: (input, init) => globalThis.fetch(input, init),
	strict: true
});

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetCatalog();
	resetVenues();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const member = (business: string) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

const event = (token: string, id: string, step: string, body?: Record<string, string>) => {
	const form = new FormData();
	for (const [k, v] of Object.entries(body ?? {})) form.set(k, v);
	const url = `http://studio.test/studio/events/${id}/edit/${step}`;
	return {
		params: { id, step },
		locals: { session: { token, roles: ['business'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL(url),
		setHeaders: vi.fn(),
		parent: vi.fn(async () => ({})),
		request: new Request(url, { method: 'POST', body: form })
	};
};

/** Where a redirect goes, an HTTP error's status, or what the action returned. */
const outcome = async (run: () => unknown) => {
	try {
		return await run();
	} catch (e) {
		if (isRedirect(e)) return { redirect: e.location };
		if (isHttpError(e)) return { error: e.status };
		throw e;
	}
};

async function newDraft() {
	const created = await gateway.createDraft(member(BUSINESS_ID), {
		name: 'Noche de cumbia',
		startsAt: '2027-03-07T01:30:00.000Z'
	});
	if (!created.ok) throw new Error(created.error.code);
	return created.value;
}

const details = (version: number, name = 'Noche de cumbia II') => ({
	name,
	date: '2027-03-06',
	time: '21:00',
	description: 'Two bands.',
	version: String(version)
});

describe('a wizard step (T5, C11)', () => {
	it('loads my draft at its step; another business, or no such draft, is the designed 404', async () => {
		const draft = await newDraft();
		const mine = (await load(event(member(BUSINESS_ID), draft.id, 'details') as never)) as {
			draft: { id: string };
			step: string;
		};
		expect(mine).toMatchObject({ draft: { id: draft.id }, step: 'details' });
		expect(
			await outcome(() => load(event(member(QUIET_BUSINESS_ID), draft.id, 'details') as never))
		).toEqual({ error: 404 });
		expect(
			await outcome(() => load(event(member(BUSINESS_ID), 'nope', 'details') as never))
		).toEqual({ error: 404 });
	});

	it('saves the details at the version read, goes on to the layout, and refuses the stale one', async () => {
		const draft = await newDraft();
		const saved = await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', details(draft.version)) as never
			)
		);
		expect(saved).toEqual({ redirect: `/studio/events/${draft.id}/edit/layout` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value).toMatchObject({
			name: 'Noche de cumbia II',
			startsAt: '2027-03-07T02:00:00.000Z',
			description: 'Two bands.',
			version: draft.version + 1
		});
		const stale = await outcome(() =>
			actions.details(
				event(
					member(BUSINESS_ID),
					draft.id,
					'details',
					details(draft.version, 'Other tab')
				) as never
			)
		);
		expect(stale).toMatchObject({
			status: 409,
			data: { failure: 'conflict', values: { name: 'Other tab' } }
		});
	});

	it('an autosave stays on the step with the new version; the next one carries it (d4)', async () => {
		const draft = await newDraft();
		const auto = (version: number, name: string) =>
			outcome(() =>
				actions.details(
					event(member(BUSINESS_ID), draft.id, 'details', {
						...details(version, name),
						autosave: '1'
					}) as never
				)
			);
		expect(await auto(draft.version, 'Noche de c')).toEqual({
			saved: true,
			version: draft.version + 1
		});
		expect(await auto(draft.version + 1, 'Noche de cumbia')).toEqual({
			saved: true,
			version: draft.version + 2
		});
		// A tab still at the first version is told, and nothing of it is saved.
		expect(await auto(draft.version, 'Other tab')).toMatchObject({
			status: 409,
			data: { failure: 'conflict' }
		});
		const limit = await outcome(() =>
			actions.limit(
				event(member(BUSINESS_ID), draft.id, 'limit', {
					limit: 'per_order',
					maxPerOrder: '4',
					version: String(draft.version + 2),
					autosave: '1'
				}) as never
			)
		);
		expect(limit).toEqual({ saved: true, version: draft.version + 3 });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value).toMatchObject({
			name: 'Noche de cumbia',
			limits: { maxPerOrder: 4 },
			version: draft.version + 3
		});
	});

	it('an emptied description is removed', async () => {
		const draft = await newDraft();
		await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', details(draft.version)) as never
			)
		);
		await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', {
					...details(draft.version + 1),
					description: ''
				}) as never
			)
		);
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && 'description' in reread.value).toBe(false);
	});

	it('refuses bad details with every problem, keeping what was typed', async () => {
		const draft = await newDraft();
		const refused = await outcome(() =>
			actions.details(
				event(member(BUSINESS_ID), draft.id, 'details', {
					...details(draft.version, ' '),
					date: '2020-01-01'
				}) as never
			)
		);
		expect(refused).toMatchObject({
			status: 400,
			data: { failure: 'invalid', issues: ['name', 'past'], values: { date: '2020-01-01' } }
		});
	});

	it('saves the limit and goes on to the review; nothing chosen is refused', async () => {
		const draft = await newDraft();
		const none = await outcome(() =>
			actions.limit(
				event(member(BUSINESS_ID), draft.id, 'limit', { version: String(draft.version) }) as never
			)
		);
		expect(none).toMatchObject({ status: 400, data: { failure: 'limit', issue: 'choose' } });
		const saved = await outcome(() =>
			actions.limit(
				event(member(BUSINESS_ID), draft.id, 'limit', {
					limit: 'per_order',
					maxPerOrder: '4',
					version: String(draft.version)
				}) as never
			)
		);
		expect(saved).toEqual({ redirect: `/studio/events/${draft.id}/edit/review` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value.limits).toEqual({ maxPerOrder: 4 });
	});

	it('another business cannot save my draft: the designed 404', async () => {
		const draft = await newDraft();
		expect(
			await outcome(() =>
				actions.limit(
					event(member(QUIET_BUSINESS_ID), draft.id, 'limit', {
						limit: 'one_per_account',
						version: String(draft.version)
					}) as never
				)
			)
		).toEqual({ error: 404 });
	});

	it('the layout step offers my venues and starts the editor from a first section', async () => {
		const draft = await newDraft();
		const data = (await load(event(member(BUSINESS_ID), draft.id, 'layout') as never)) as {
			venues: { id: string }[];
			layout: { blocks: { kind: string }[] };
		};
		expect(data.venues.map((v) => v.id)).toContain(SAMPLE_VENUE_ID);
		expect(data.layout.blocks).toEqual([expect.objectContaining({ kind: 'seated' })]);
	});

	it('copies a venue layout (R9) and goes on to the prices; the venue does not change', async () => {
		const draft = await newDraft();
		const copied = await outcome(() =>
			actions.copy(
				event(member(BUSINESS_ID), draft.id, 'layout', {
					layout: `${SAMPLE_VENUE_ID}/concert`,
					version: String(draft.version)
				}) as never
			)
		);
		expect(copied).toEqual({ redirect: `/studio/events/${draft.id}/edit/prices` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value).toMatchObject({
			venue: { name: 'Sample theatre', city: 'Cuenca', coordinates: sampleVenue.coordinates },
			venueRef: { venueId: SAMPLE_VENUE_ID, layoutId: 'concert' },
			seatMap: { blocks: sampleVenue.layouts[0].blocks }
		});
		const venue = await gateway.venue(member(BUSINESS_ID), SAMPLE_VENUE_ID);
		expect(venue.ok && venue.value.version).toBe(sampleVenue.version);
	});

	it('nothing chosen, or another business’s venue, is "choose one"', async () => {
		const draft = await newDraft();
		expect(
			await outcome(() =>
				actions.copy(
					event(member(BUSINESS_ID), draft.id, 'layout', {
						version: String(draft.version)
					}) as never
				)
			)
		).toMatchObject({ status: 400, data: { failure: 'copy' } });
		const quiet = await gateway.createDraft(member(QUIET_BUSINESS_ID), {
			name: 'Quiet night',
			startsAt: '2027-03-07T01:30:00.000Z'
		});
		if (!quiet.ok) throw new Error(quiet.error.code);
		expect(
			await outcome(() =>
				actions.copy(
					event(member(QUIET_BUSINESS_ID), quiet.value.id, 'layout', {
						layout: `${SAMPLE_VENUE_ID}/concert`,
						version: String(quiet.value.version)
					}) as never
				)
			)
		).toMatchObject({ status: 400, data: { failure: 'copy' } });
		const unchanged = await gateway.getDraft(member(QUIET_BUSINESS_ID), quiet.value.id);
		expect(unchanged.ok && unchanged.value.seatMap).toBeUndefined();
	});

	it('prices go on the saved blocks; a bad one is named and nothing is saved', async () => {
		const draft = await newDraft();
		await outcome(() =>
			actions.copy(
				event(member(BUSINESS_ID), draft.id, 'layout', {
					layout: `${SAMPLE_VENUE_ID}/concert`,
					version: String(draft.version)
				}) as never
			)
		);
		const [first, second] = sampleVenue.layouts[0].blocks;
		const v = String(draft.version + 1);
		const bad = await outcome(() =>
			actions.prices(
				event(member(BUSINESS_ID), draft.id, 'prices', {
					[`price.${first.id}`]: 'ten',
					version: v
				}) as never
			)
		);
		expect(bad).toMatchObject({
			status: 400,
			data: { failure: 'prices', issues: [first.id], prices: { [first.id]: 'ten' } }
		});
		const saved = await outcome(() =>
			actions.prices(
				event(member(BUSINESS_ID), draft.id, 'prices', {
					[`price.${first.id}`]: '25',
					[`price.${second.id}`]: '12,50',
					version: v
				}) as never
			)
		);
		expect(saved).toEqual({ redirect: `/studio/events/${draft.id}/edit/limit` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		const blocks =
			reread.ok && 'blocks' in reread.value.seatMap! ? reread.value.seatMap.blocks : [];
		expect(blocks.slice(0, 2).map((b) => b.priceCents)).toEqual([2500, 1250]);
	});

	it('a layout edited here keeps each block’s price; a stale version is "changed elsewhere"', async () => {
		const draft = await newDraft();
		await outcome(() =>
			actions.copy(
				event(member(BUSINESS_ID), draft.id, 'layout', {
					layout: `${SAMPLE_VENUE_ID}/concert`,
					version: String(draft.version)
				}) as never
			)
		);
		const [first] = sampleVenue.layouts[0].blocks;
		await outcome(() =>
			actions.prices(
				event(member(BUSINESS_ID), draft.id, 'prices', {
					[`price.${first.id}`]: '30',
					version: String(draft.version + 1)
				}) as never
			)
		);
		const layout = { id: 'event', name: 'Event', blocks: [{ ...first, name: 'Renamed' }] };
		const body = {
			venueName: 'Casa de la Música',
			venueCity: 'Quito',
			layout: JSON.stringify(layout)
		};
		const stale = await outcome(() =>
			actions.build(
				event(member(BUSINESS_ID), draft.id, 'layout', { ...body, version: '1' }) as never
			)
		);
		expect(stale).toMatchObject({
			status: 409,
			data: { failure: 'conflict', venue: { venueName: 'Casa de la Música' } }
		});
		const built = await outcome(() =>
			actions.build(
				event(member(BUSINESS_ID), draft.id, 'layout', {
					...body,
					version: String(draft.version + 2)
				}) as never
			)
		);
		expect(built).toEqual({ redirect: `/studio/events/${draft.id}/edit/prices` });
		const reread = await gateway.getDraft(member(BUSINESS_ID), draft.id);
		expect(reread.ok && reread.value).toMatchObject({
			venue: { name: 'Casa de la Música', city: 'Quito' },
			seatMap: { blocks: [{ id: first.id, name: 'Renamed', priceCents: 3000 }] }
		});
	});

	describe('publishing from the review (T7, F3 slice e)', () => {
		/** A draft with everything publishing asks for, at the version it ends at. */
		async function ready() {
			const draft = await newDraft();
			const patched = await gateway.patchDraft(member(BUSINESS_ID), draft.id, {
				version: draft.version,
				venue: { name: 'Teatro Sucre', city: 'Quito' },
				seatMap: {
					blocks: [{ kind: 'standing', id: 'pista', name: 'Pista', capacity: 50, priceCents: 1500 }]
				},
				limits: { maxPerOrder: 4 }
			});
			if (!patched.ok) throw new Error(patched.error.code);
			return patched.value;
		}
		const publish = (token: string, id: string, body: Record<string, string>) =>
			outcome(() => actions.publish(event(token, id, 'review', body) as never));

		it('publishes with the box ticked and goes to the event’s page; the public can read it', async () => {
			const draft = await ready();
			const done = await publish(member(BUSINESS_ID), draft.id, {
				confirm: 'on',
				version: String(draft.version)
			});
			expect(done).toEqual({ redirect: `/studio/events/${draft.id}` });
			const read = await gateway.getDraft(member(BUSINESS_ID), draft.id);
			expect(read.ok && read.value.status).toBe('published');
			expect((await gateway.getEvent(draft.id)).ok).toBe(true);
		});

		it('without the box ticked nothing is published', async () => {
			const draft = await ready();
			expect(
				await publish(member(BUSINESS_ID), draft.id, { version: String(draft.version) })
			).toMatchObject({
				status: 400,
				data: { failure: 'confirm' }
			});
			const read = await gateway.getDraft(member(BUSINESS_ID), draft.id);
			expect(read.ok && read.value.status).toBe('draft');
		});

		it('a draft that changed since the review is "changed elsewhere", not published', async () => {
			const draft = await ready();
			await gateway.patchDraft(member(BUSINESS_ID), draft.id, {
				version: draft.version,
				name: 'Renamed'
			});
			expect(
				await publish(member(BUSINESS_ID), draft.id, {
					confirm: 'on',
					version: String(draft.version)
				})
			).toMatchObject({ status: 409, data: { failure: 'conflict' } });
		});

		it('an incomplete draft names the steps still missing', async () => {
			const draft = await newDraft();
			expect(
				await publish(member(BUSINESS_ID), draft.id, {
					confirm: 'on',
					version: String(draft.version)
				})
			).toMatchObject({ status: 422, data: { failure: 'incomplete', steps: ['layout', 'limit'] } });
		});

		it('another business gets the designed 404, and a published event’s steps go to its page', async () => {
			const draft = await ready();
			expect(
				await publish(member(QUIET_BUSINESS_ID), draft.id, {
					confirm: 'on',
					version: String(draft.version)
				})
			).toEqual({ error: 404 });
			await publish(member(BUSINESS_ID), draft.id, {
				confirm: 'on',
				version: String(draft.version)
			});
			expect(
				await outcome(() => load(event(member(BUSINESS_ID), draft.id, 'details') as never))
			).toEqual({
				redirect: `/studio/events/${draft.id}`
			});
		});
	});
});
