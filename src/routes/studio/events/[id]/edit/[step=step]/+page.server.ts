import { type ActionFailure, error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import type { EventDraft, EventDraftPatch, VenueLayout } from '#lib/api/schemas.js';
import { m } from '#lib/paraglide/messages.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import {
	type WizardFailure,
	readBuild,
	readCopy,
	readDetails,
	readLimit,
	readPrices,
	readVersion
} from '#lib/server/event-form.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { firstLayout } from '#lib/server/venue-form.js';
import {
	copyLayout,
	venueOf,
	editableLayout,
	priceItems,
	priced,
	withPrices
} from '#lib/studio/draft-layout.js';
import { type WizardStep, isWizardStep, nextStep } from '#lib/studio/wizard.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/** How many of the business's venues the layout step offers (one page of C10). */
const VENUES_SHOWN = 100;

/**
 * One step of an event's wizard (T5, C11): the draft, read again on every visit so a reload or
 * another device sees what was saved. Another business's draft, or one that is not there, is
 * the designed 404; an event that is no longer a draft goes to its own page in the Studio. The
 * layout step also reads the business's venues (C10); if they cannot be read, the step still
 * offers to build a layout here.
 */
export const load: PageServerLoad = async ({
	params,
	locals,
	fetch,
	cookies,
	url,
	setHeaders,
	parent
}) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	await parent();
	const session = locals.session;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const id = z.uuid().safeParse(params.id);
	if (!id.success || !isWizardStep(params.step)) error(404, 'not_found');
	const gateway = gatewayFor(fetch);
	const draft = await gateway.getDraft(session.token, id.data);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`draft unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	if (draft.value.status !== 'draft') redirect(303, localizeHref(`/studio/events/${id.data}`));
	const step = params.step as WizardStep;
	if (step !== 'layout') return { draft: draft.value, step };

	const venues = await gateway.venues(session.token, { limit: VENUES_SHOWN });
	if (!venues.ok)
		console.error(`venues unavailable (${venues.error.code}, ${venues.error.requestId})`);
	const layout: VenueLayout =
		editableLayout(draft.value.seatMap, m.venue_layout_default()) ??
		firstLayout(m.venue_layout_default(), m.be_new_seated());
	return {
		draft: draft.value,
		step,
		venues: venues.ok ? venues.value.items : null,
		layout
	};
};

type Kept = Pick<Extract<WizardFailure, { failure: 'conflict' }>, 'values' | 'venue' | 'prices'>;

/** Ends the request the way every gateway refusal on a step does; returns a page failure. */
function refused(
	event: RequestEvent,
	e: { kind: string; code: string; requestId?: string },
	kept: Kept,
	what: string
): ActionFailure<WizardFailure> {
	const { cookies, url } = event;
	if (e.kind === 'unauthorized')
		sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
	if (e.kind === 'not_found') error(404, 'not_found');
	if (e.code === 'event_not_draft')
		redirect(303, localizeHref(`/studio/events/${z.uuid().parse(event.params.id)}`));
	if (e.code === 'version_conflict')
		return fail<WizardFailure>(409, { failure: 'conflict', ...kept });
	console.error(`${what} (${e.code}, ${e.requestId})`);
	return fail<WizardFailure>(503, { failure: 'unavailable', ...kept });
}

const draftId = (event: RequestEvent) => {
	if (!event.locals.session)
		redirect(303, loginRedirect(localizeHref('/auth/login'), event.url.pathname));
	const id = z.uuid().safeParse(event.params.id);
	if (!id.success) error(404, 'not_found');
	return { token: event.locals.session.token, id: id.data };
};

/** The wizard's steps for the parts catalog says publishing still needs (C11 `event_incomplete`). */
function stepsFor(details: unknown): ('layout' | 'prices' | 'limit')[] {
	const missing = z.object({ missing: z.array(z.string()) }).safeParse(details);
	const parts = missing.success ? missing.data.missing : [];
	const steps = new Set<'layout' | 'prices' | 'limit'>();
	for (const part of parts) {
		if (part === 'venue' || part === 'seatMap') steps.add('layout');
		else if (part === 'prices') steps.add('prices');
		else if (part === 'limits') steps.add('limit');
	}
	return [...steps];
}

/** What an autosave gets back: the draft's new version, for the next save to carry. */
export type Autosaved = { saved: true; version: number };

/** Whether the post is the page saving itself after a pause (d4), not "Save and continue". */
const autosaving = (form: FormData) => form.get('autosave') === '1';

/**
 * Patches the draft at the version the page was read at, then goes on to the next step; an
 * autosave stays on the step and gets the new version instead. A stale version is "changed
 * elsewhere": the page keeps what was typed and offers to reload.
 */
async function save(
	event: RequestEvent,
	form: FormData,
	patch: Omit<EventDraftPatch, 'version'>,
	step: WizardStep,
	kept: Kept = {}
) {
	const { token, id } = draftId(event);
	const version = readVersion(form);
	if (version === null) return fail(409, { failure: 'conflict', ...kept } satisfies WizardFailure);
	const saved = await gatewayFor(event.fetch).patchDraft(token, id, { ...patch, version });
	if (saved.ok && autosaving(form))
		return { saved: true, version: saved.value.version } satisfies Autosaved;
	if (saved.ok)
		redirect(303, localizeHref(`/studio/events/${saved.value.id}/edit/${nextStep(step)}`));
	return refused(event, saved.error, kept, 'draft not saved');
}

/**
 * The draft as it is now, for a step that builds on what it holds (a layout keeps its prices,
 * prices go on its blocks). Read at the version the page was: if someone saved in between, the
 * answer is "changed elsewhere" before anything is patched.
 */
async function current(
	event: RequestEvent,
	version: number | null,
	kept: Kept
): Promise<{ ok: true; draft: EventDraft } | { ok: false; failure: ActionFailure<WizardFailure> }> {
	const { token, id } = draftId(event);
	const read = await gatewayFor(event.fetch).getDraft(token, id);
	if (!read.ok)
		return { ok: false, failure: refused(event, read.error, kept, 'draft unavailable') };
	if (read.value.status !== 'draft') redirect(303, localizeHref(`/studio/events/${read.value.id}`));
	if (version === null || read.value.version !== version)
		return {
			ok: false,
			failure: fail<WizardFailure>(409, { failure: 'conflict', ...kept })
		};
	return { ok: true, draft: read.value };
}

export const actions: Actions = {
	details: async (event) => {
		const form = await event.request.formData();
		const read = readDetails(form);
		if (!read.ok)
			return fail(400, {
				failure: 'invalid',
				issues: read.issues,
				values: read.values
			} satisfies WizardFailure);
		// An emptied description is removed (merge patch: null deletes).
		const { name, startsAt, description } = read.details;
		return save(event, form, { name, startsAt, description: description ?? null }, 'details', {
			values: read.values
		});
	},

	/** A venue's saved layout, copied into the event (R9): the venue never changes with it. */
	copy: async (event) => {
		const form = await event.request.formData();
		const pick = readCopy(form);
		if (!pick) return fail(400, { failure: 'copy' } satisfies WizardFailure);
		const version = readVersion(form);
		const now = await current(event, version, {});
		if (!now.ok) return now.failure;
		const venue = await gatewayFor(event.fetch).venue(draftId(event).token, pick.venueId);
		if (!venue.ok) {
			if (venue.error.kind === 'not_found')
				return fail(400, { failure: 'copy' } satisfies WizardFailure);
			return refused(event, venue.error, {}, 'venue unavailable');
		}
		const patch = copyLayout(venue.value, pick.layoutId, now.draft.seatMap);
		if (!patch) return fail(400, { failure: 'copy' } satisfies WizardFailure);
		return save(event, form, patch, 'layout');
	},

	/** A layout built or edited here, with where the event is. Blocks keep their prices. */
	build: async (event) => {
		const form = await event.request.formData();
		const read = readBuild(form);
		if (!read.ok)
			return fail(400, {
				failure: 'build',
				issues: read.issues,
				venue: read.values
			} satisfies WizardFailure);
		const version = readVersion(form);
		const kept = { venue: read.values };
		const now = await current(event, version, kept);
		if (!now.ok) return now.failure;
		const seatMap = { blocks: priced(read.layout.blocks, now.draft.seatMap) };
		const venue = venueOf(read.venue, now.draft.venue);
		return save(event, form, { venue, seatMap }, 'layout', kept);
	},

	/** A price per block of the draft's layout, read again so the prices go on what is saved. */
	prices: async (event) => {
		const form = await event.request.formData();
		const version = readVersion(form);
		const typed = Object.fromEntries(
			[...form.keys()]
				.filter((k) => k.startsWith('price.'))
				.map((k) => [k.slice('price.'.length), form.get(k)?.toString() ?? ''])
		);
		const now = await current(event, version, { prices: typed });
		if (!now.ok) return now.failure;
		const seatMap = now.draft.seatMap;
		if (!seatMap) redirect(303, localizeHref(`/studio/events/${now.draft.id}/edit/layout`));
		const read = readPrices(
			form,
			priceItems(seatMap).map((i) => i.id)
		);
		if (!read.ok)
			return fail(400, {
				failure: 'prices',
				issues: read.issues,
				prices: read.values
			} satisfies WizardFailure);
		return save(event, form, { seatMap: withPrices(seatMap, read.prices) }, 'prices', {
			prices: read.values
		});
	},

	/**
	 * Publishing (T7): only with the box ticked that names what locks, and only the version the
	 * review showed. A draft that changed since is "changed elsewhere"; catalog's 422 names the
	 * steps still missing. Then the event's page in the Studio, which has its public link.
	 */
	publish: async (event) => {
		const form = await event.request.formData();
		if (form.get('confirm') !== 'on')
			return fail(400, { failure: 'confirm' } satisfies WizardFailure);
		const now = await current(event, readVersion(form), {});
		if (!now.ok) return now.failure;
		const { token, id } = draftId(event);
		const published = await gatewayFor(event.fetch).publishEvent(token, id);
		if (published.ok) redirect(303, localizeHref(`/studio/events/${id}`));
		if (published.error.code === 'event_incomplete')
			return fail(422, {
				failure: 'incomplete',
				steps: stepsFor(published.error.details)
			} satisfies WizardFailure);
		// Published in between (another tab): it is on sale, so show it.
		if (published.error.code === 'conflict') redirect(303, localizeHref(`/studio/events/${id}`));
		return refused(event, published.error, {}, 'event not published');
	},

	limit: async (event) => {
		const form = await event.request.formData();
		const read = readLimit(form);
		if (!read.ok)
			return fail(400, {
				failure: 'limit',
				issue: read.issue,
				values: read.values
			} satisfies WizardFailure);
		return save(event, form, { limits: read.limits }, 'limit');
	}
};
