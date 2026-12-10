import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import type { EventDraftPatch } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import {
	type DetailsValues,
	type WizardFailure,
	readDetails,
	readLimit,
	readVersion
} from '#lib/server/event-form.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { type WizardStep, isWizardStep, nextStep } from '#lib/studio/wizard.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/**
 * One step of an event's wizard (T5, C11): the draft, read again on every visit so a reload or
 * another device sees what was saved. Another business's draft, or one that is not there, is
 * the designed 404; an event that is no longer a draft goes back to the Studio's list.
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
	const draft = await gatewayFor(fetch).getDraft(session.token, id.data);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`draft unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	if (draft.value.status !== 'draft') redirect(303, localizeHref('/studio'));
	return { draft: draft.value, step: params.step as WizardStep };
};

/**
 * Patches the draft at the version the page was read at, then goes on to the next step. A stale
 * version is "changed elsewhere": the page keeps what was typed and offers to reload.
 */
async function save(
	{ params, locals, fetch, cookies, url }: RequestEvent,
	version: number | null,
	patch: Omit<EventDraftPatch, 'version'>,
	step: WizardStep,
	values?: DetailsValues
) {
	// Typed details go back with a refusal, so a page without JavaScript keeps them too.
	const kept = values ? { values } : {};
	if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const id = z.uuid().safeParse(params.id);
	if (!id.success) error(404, 'not_found');
	if (version === null) return fail(409, { failure: 'conflict', ...kept } satisfies WizardFailure);
	const saved = await gatewayFor(fetch).patchDraft(locals.session.token, id.data, {
		...patch,
		version
	});
	if (saved.ok)
		redirect(303, localizeHref(`/studio/events/${saved.value.id}/edit/${nextStep(step)}`));
	const e = saved.error;
	if (e.kind === 'unauthorized')
		sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
	if (e.kind === 'not_found') error(404, 'not_found');
	if (e.code === 'event_not_draft') redirect(303, localizeHref('/studio'));
	if (e.code === 'version_conflict')
		return fail(409, { failure: 'conflict', ...kept } satisfies WizardFailure);
	console.error(`draft not saved (${e.code}, ${e.requestId})`);
	return fail(503, { failure: 'unavailable', ...kept } satisfies WizardFailure);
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
		return save(
			event,
			readVersion(form),
			{ name, startsAt, description: description ?? null },
			'details',
			read.values
		);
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
		return save(event, readVersion(form), { limits: read.limits }, 'limit');
	}
};
