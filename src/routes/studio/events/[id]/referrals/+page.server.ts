import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { type Discount, MIN_CHARGE_CENTS, ReferralCode } from '#lib/api/schemas.js';
import { money } from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import {
	type ReferralFormField,
	type ReferralFormValues,
	readReferralForm
} from '#lib/server/referral-form.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { pricesLeftTooSmall } from '#lib/server/small-charge.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/** One code as the page lists it, with the link to share. */
export type ReferralRow = {
	code: string;
	label: string;
	discount: { kind: 'fixed'; amountCents: number } | { kind: 'percent'; percent: number } | null;
	maxTickets: number | null;
	active: boolean;
	used: boolean;
	/** Why one ticket with this code may not be payable, in the page's language; else null. */
	warning: string | null;
	/** `/r/{code}` on TicketStudio (decision 1 of the spec): absolute, as it is copied. */
	url: string;
};

const target = (event: RequestEvent) => {
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const id = z.uuid().safeParse(event.params.id);
	if (!id.success) error(404, 'not_found');
	return { token: event.locals.session.token, id: id.data, here };
};

/**
 * A code that leaves one ticket at 1 to 49 cents (F7 slice b, decision 7): which prices, and that
 * a card cannot be charged so little. Written here: this page is at its JavaScript budget.
 */
function smallCharge(prices: number[], discount: Discount | null, currency: string) {
	const small = pricesLeftTooSmall(prices, discount);
	if (!small.length) return null;
	const locale = getLocale();
	return m.referrals_small_charge({
		prices: new Intl.ListFormat(locale, { type: 'disjunction' }).format(
			small.map((price) => money(price, currency, locale))
		),
		min: money(MIN_CHARGE_CENTS, currency, locale)
	});
}

/**
 * An event's referral codes in the Studio (F5 slice a, decision 5): the newest first, a page at
 * a time by promotions' cursor, each with its link, and the form for a new one. Codes exist only
 * for an event on sale (decision 3), so a draft or a cancelled event goes back to its own page;
 * another business's event is the designed 404.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const { token, id, here } = target(event);
	const gateway = gatewayFor(event.fetch);
	const draft = await gateway.getDraft(token, id);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`event unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	const e = draft.value;
	if (e.status !== 'published') redirect(303, localizeHref(`/studio/events/${e.id}`));

	const cursor = event.url.searchParams.get('cursor') || undefined;
	const page = await gateway.referrals(token, id, { cursor });
	const eventPart = { id: e.id, name: e.name, currency: e.currency };
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (page.error.code === 'invalid_cursor')
			redirect(303, localizeHref(`/studio/events/${id}/referrals`));
		console.error(`referrals unavailable (${page.error.code}, ${page.error.requestId})`);
		return { event: eventPart, codes: null, nextCursor: null, more: Boolean(cursor) };
	}
	const map = e.seatMap;
	const prices = (!map ? [] : 'blocks' in map ? map.blocks : map.sections).flatMap(
		(block) => block.priceCents ?? []
	);
	const codes: ReferralRow[] = page.value.items.map((r) => ({
		code: r.code,
		label: r.label,
		discount: r.discount,
		maxTickets: r.maxTickets,
		active: r.active,
		used: r.used,
		warning: smallCharge(prices, r.discount, e.currency),
		url: new URL(`/r/${r.code}`, event.url.origin).href
	}));
	return { event: eventPart, codes, nextCursor: page.value.nextCursor, more: Boolean(cursor) };
};

/** Why a new code was refused; what was typed comes back with it. */
export type ReferralFailure =
	| { failure: 'invalid'; fields: ReferralFormField[]; values: ReferralFormValues }
	| { failure: 'taken'; values: ReferralFormValues }
	// The message comes from the server: this page is at its JavaScript budget (slice d).
	| { failure: 'too_many'; values: ReferralFormValues; message: string }
	| { failure: 'unavailable'; values?: ReferralFormValues };

export const actions: Actions = {
	/**
	 * A new code. One the business typed and someone has is "taken", with what was typed; a
	 * suggested one that collides is suggested again, twice at most. The 101st code of an event
	 * is "too_many" (slice d, decision 3).
	 */
	create: async (event) => {
		const { token, id, here } = target(event);
		const form = await event.request.formData();
		const gateway = gatewayFor(event.fetch);
		let read = readReferralForm(form);
		for (let attempt = 0; ; attempt++) {
			if (!read.ok)
				return fail(400, {
					failure: 'invalid',
					fields: read.fields,
					values: read.values
				} satisfies ReferralFailure);
			const created = await gateway.createReferral(token, id, read.input);
			if (created.ok) return { created: created.value.code };
			const e = created.error;
			if (e.kind === 'unauthorized')
				sessionRejected(event.cookies, localizeHref('/auth/login'), here);
			if (e.kind === 'not_found') error(404, 'not_found');
			if (e.code === 'code_taken' && read.suggested && attempt < 2) {
				read = readReferralForm(form, undefined, true);
				continue;
			}
			if (e.code === 'code_taken')
				return fail(409, { failure: 'taken', values: read.values } satisfies ReferralFailure);
			if (e.code === 'too_many_codes')
				return fail(409, {
					failure: 'too_many',
					values: read.values,
					message: m.referrals_too_many()
				} satisfies ReferralFailure);
			console.error(`referral not created (${e.code}, ${e.requestId})`);
			return fail(503, { failure: 'unavailable', values: read.values } satisfies ReferralFailure);
		}
	},

	/** Turns a code off or on; off, its link still opens the event, with no discount. */
	toggle: async (event) => {
		const { token, id, here } = target(event);
		const form = await event.request.formData();
		const code = ReferralCode.safeParse(form.get('code')?.toString());
		const active = form.get('active')?.toString();
		if (!code.success || (active !== 'true' && active !== 'false')) error(400, 'bad_request');
		const saved = await gatewayFor(event.fetch).patchReferral(token, id, code.data, {
			active: active === 'true'
		});
		if (saved.ok) return { toggled: saved.value.code, active: saved.value.active };
		const e = saved.error;
		if (e.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (e.kind === 'not_found') error(404, 'not_found');
		console.error(`referral not changed (${e.code}, ${e.requestId})`);
		return fail(503, { failure: 'unavailable' } satisfies ReferralFailure);
	}
};
