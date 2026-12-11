/**
 * What the wizard's steps post (F3 d3): plain form fields, read and checked here against C11's
 * own rules before the gateway sees them, so a page without JavaScript gets the same answers.
 */
import { z } from 'zod';
import { EVENT_DESCRIPTION_MAX, EVENT_NAME_MAX } from '#lib/api/event-limits.js';
import { EventInput, type Limits, VenueLayout } from '#lib/api/schemas.js';
import { centsFrom } from '#lib/studio/draft-layout.js';
import { validateLayout } from '#lib/studio/layout.js';
import { STUDIO_MAX_PER_ORDER, startsAtFrom } from '#lib/studio/wizard.js';

/** A details field the page marks, and why: each has one message in either language. */
export type DetailsIssue = 'name' | 'date' | 'past' | 'description';
export type DetailsValues = { name: string; date: string; time: string; description: string };
export type DetailsForm =
	| {
			ok: true;
			details: { name: string; startsAt: string; description?: string };
			values: DetailsValues;
	  }
	| { ok: false; issues: DetailsIssue[]; values: DetailsValues };

const text = (form: FormData, key: string) => form.get(key)?.toString() ?? '';

/** The details step: name, date and time in Ecuador, an optional description. */
export function readDetails(form: FormData, now = Date.now()): DetailsForm {
	const values: DetailsValues = {
		name: text(form, 'name'),
		date: text(form, 'date'),
		time: text(form, 'time'),
		description: text(form, 'description')
	};
	const issues: DetailsIssue[] = [];
	const name = values.name.trim();
	if (!name || name.length > EVENT_NAME_MAX) issues.push('name');
	const startsAt = startsAtFrom(values.date, values.time);
	if (!startsAt) issues.push('date');
	else if (Date.parse(startsAt) <= now) issues.push('past');
	const description = values.description.trim();
	if (description.length > EVENT_DESCRIPTION_MAX) issues.push('description');
	if (issues.length || !startsAt) return { ok: false, issues, values };
	return {
		ok: true,
		details: { name, startsAt, ...(description ? { description } : {}) },
		values
	};
}

/** What the limit step posts: one per account, or up to N per order (1–10, SPEC T5). */
export type LimitForm =
	| { ok: true; limits: Limits }
	| { ok: false; issue: 'choose' | 'max'; values: { limit: string; maxPerOrder: string } };

const PerOrder = z.coerce.number().int().min(1).max(STUDIO_MAX_PER_ORDER);

export function readLimit(form: FormData): LimitForm {
	const values = { limit: text(form, 'limit'), maxPerOrder: text(form, 'maxPerOrder') };
	if (values.limit === 'one_per_account') return { ok: true, limits: { onePerAccount: true } };
	if (values.limit !== 'per_order') return { ok: false, issue: 'choose', values };
	const max = PerOrder.safeParse(values.maxPerOrder);
	if (!max.success) return { ok: false, issue: 'max', values };
	return { ok: true, limits: { maxPerOrder: max.data } };
}

/** The layout step's "from your venues": which venue and which of its layouts. */
export function readCopy(form: FormData): { venueId: string; layoutId: string } | null {
	const [venueId, layoutId, ...rest] = text(form, 'layout').split('/');
	const parsed = z
		.object({ venueId: z.uuid(), layoutId: z.string().regex(/^[a-z0-9-]{1,32}$/) })
		.safeParse({ venueId, layoutId });
	return parsed.success && rest.length === 0 ? parsed.data : null;
}

/** A layout built or edited on the layout step: where it is, and the blocks (JSON). */
export type BuildIssue = 'venueName' | 'venueCity' | 'layout';
export type BuildValues = { venueName: string; venueCity: string };
export type BuildForm =
	| { ok: true; venue: { name: string; city: string }; layout: VenueLayout; values: BuildValues }
	| { ok: false; issues: BuildIssue[]; values: BuildValues };

const VenueName = EventInput.shape.venue.shape.name;
const VenueCity = EventInput.shape.venue.shape.city;

export function readBuild(form: FormData): BuildForm {
	const values = { venueName: text(form, 'venueName'), venueCity: text(form, 'venueCity') };
	const issues: BuildIssue[] = [];
	const name = VenueName.safeParse(values.venueName);
	const city = VenueCity.safeParse(values.venueCity);
	if (!name.success) issues.push('venueName');
	if (!city.success) issues.push('venueCity');
	let layout: VenueLayout | null = null;
	try {
		const parsed = VenueLayout.safeParse(JSON.parse(text(form, 'layout')));
		if (parsed.success && validateLayout(parsed.data).length === 0) layout = parsed.data;
	} catch {
		// not JSON: the editor never sends that
	}
	if (!layout) issues.push('layout');
	if (!name.success || !city.success || !layout) return { ok: false, issues, values };
	return { ok: true, venue: { name: name.data, city: city.data }, layout, values };
}

/**
 * The prices step: `price.{block id}` in dollars for each block the draft has. A blank price is
 * left missing (the draft may lack one until it is published); a bad one is named.
 */
export type PricesForm =
	| { ok: true; prices: Record<string, number>; values: Record<string, string> }
	| { ok: false; issues: string[]; values: Record<string, string> };

export function readPrices(form: FormData, ids: string[]): PricesForm {
	const values: Record<string, string> = {};
	const prices: Record<string, number> = {};
	const issues: string[] = [];
	for (const id of ids) {
		const typed = text(form, `price.${id}`).trim();
		values[id] = typed;
		if (!typed) continue;
		const cents = centsFrom(typed);
		if (cents === null) issues.push(id);
		else prices[id] = cents;
	}
	return issues.length ? { ok: false, issues, values } : { ok: true, prices, values };
}

/**
 * What a refused step gives the page. What was typed comes back with it (`values` for the
 * details, `venue` for a built layout, `prices` for the prices), so a page without JavaScript
 * keeps it too.
 */
type Kept = { values?: DetailsValues; venue?: BuildValues; prices?: Record<string, string> };
export type WizardFailure =
	| { failure: 'invalid'; issues: DetailsIssue[]; values: DetailsValues }
	| { failure: 'limit'; issue: 'choose' | 'max'; values: { limit: string; maxPerOrder: string } }
	| { failure: 'copy' }
	| { failure: 'build'; issues: BuildIssue[]; venue: BuildValues }
	| { failure: 'prices'; issues: string[]; prices: Record<string, string> }
	| { failure: 'confirm' }
	| { failure: 'incomplete'; steps: ('details' | 'layout' | 'prices' | 'limit')[] }
	| ({ failure: 'conflict' } & Kept)
	| ({ failure: 'unavailable' } & Kept);

const Version = z.coerce.number().int().min(1);

/** The draft's version the page was read at, posted as a hidden field; null if missing or bad. */
export function readVersion(form: FormData): number | null {
	const version = Version.safeParse(text(form, 'version'));
	return version.success ? version.data : null;
}
