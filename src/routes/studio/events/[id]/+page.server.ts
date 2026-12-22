import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { localizeHref } from '#lib/paraglide/runtime.js';
import {
	type DetailsIssue,
	type DetailsValues,
	readDetails,
	readVersion
} from '#lib/server/event-form.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { ticketsLeft } from '#lib/studio/tickets-left.js';
import { firstUnfinished } from '#lib/studio/wizard.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/**
 * An event's page in the Studio (T7, F3 slice e). A draft resumes here: the page sends it on to
 * the first step it has not finished (d4). A published or cancelled event is shown: its status,
 * date and venue, tickets left (C2, published only), its public link to copy or share and,
 * while it is on sale, its details to edit (C11: only name, startsAt and description change
 * after publishing). Another business's event is the designed 404.
 */
export const load: PageServerLoad = async ({
	params,
	locals,
	fetch,
	cookies,
	url,
	parent,
	setHeaders
}) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	await parent();
	const session = locals.session;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const id = z.uuid().safeParse(params.id);
	if (!id.success) error(404, 'not_found');
	const gateway = gatewayFor(fetch);
	const draft = await gateway.getDraft(session.token, id.data);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`draft unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	const e = draft.value;
	if (e.status === 'draft')
		redirect(303, localizeHref(`/studio/events/${e.id}/edit/${firstUnfinished(e)}`));

	let left: number | null = null;
	if (e.status === 'published') {
		const availability = await gateway.availability(e.id);
		if (availability.ok) left = ticketsLeft(availability.value);
		// The page still shows; the count says it is unknown, and the log says why.
		else
			console.error(
				`availability unavailable for ${e.id} (${availability.error.code}, ${availability.error.requestId})`
			);
	}
	return {
		event: {
			id: e.id,
			status: e.status,
			name: e.name,
			slug: e.slug,
			startsAt: e.startsAt,
			description: e.description ?? '',
			venue: e.venue ?? null,
			capacity: e.capacity,
			version: e.version,
			// C23: when and why an admin cancelled it; the business reads what buyers read.
			cancellation: e.cancellation ?? null
		},
		left,
		// Absolute, as it is copied and shared: in the page's language.
		publicUrl: new URL(localizeHref(`/events/${e.slug}`), url.origin).href
	};
};

/** Why a details save was refused; what was typed comes back with it. */
export type EventPageFailure =
	| { failure: 'invalid'; issues: DetailsIssue[]; values: DetailsValues }
	| { failure: 'conflict' | 'unavailable'; values: DetailsValues };

/** What a save gets back: the event's new version, for the next save to carry. */
export type DetailsSaved = { saved: true; version: number };

const target = (event: RequestEvent) => {
	if (!event.locals.session)
		redirect(303, loginRedirect(localizeHref('/auth/login'), event.url.pathname));
	const id = z.uuid().safeParse(event.params.id);
	if (!id.success) error(404, 'not_found');
	return { token: event.locals.session.token, id: id.data };
};

export const actions: Actions = {
	/**
	 * The details of an event on sale (C11 after e1), at the version the page was read at. The
	 * page stays: an autosave and "Save the details" both get the new version back. A stale
	 * version is "changed elsewhere" and keeps what was typed; an event no longer on sale
	 * (cancelled meanwhile) shows as it is now.
	 */
	details: async (event) => {
		const form = await event.request.formData();
		const read = readDetails(form);
		if (!read.ok)
			return fail(400, {
				failure: 'invalid',
				issues: read.issues,
				values: read.values
			} satisfies EventPageFailure);
		const { token, id } = target(event);
		const values = read.values;
		const version = readVersion(form);
		if (version === null)
			return fail(409, { failure: 'conflict', values } satisfies EventPageFailure);
		const { name, startsAt, description } = read.details;
		const saved = await gatewayFor(event.fetch).patchDraft(token, id, {
			name,
			startsAt,
			// An emptied description is removed (merge patch: null deletes).
			description: description ?? null,
			version
		});
		if (saved.ok) return { saved: true, version: saved.value.version } satisfies DetailsSaved;
		const e = saved.error;
		if (e.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), event.url.pathname);
		if (e.kind === 'not_found') error(404, 'not_found');
		if (e.code === 'event_not_draft') redirect(303, localizeHref(`/studio/events/${id}`));
		if (e.code === 'version_conflict')
			return fail(409, { failure: 'conflict', values } satisfies EventPageFailure);
		console.error(`event details not saved (${e.code}, ${e.requestId})`);
		return fail(503, { failure: 'unavailable', values } satisfies EventPageFailure);
	}
};
