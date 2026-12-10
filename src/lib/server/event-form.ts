/**
 * What the wizard's steps post (F3 d3): plain form fields, read and checked here against C11's
 * own rules before the gateway sees them, so a page without JavaScript gets the same answers.
 */
import { z } from 'zod';
import { EVENT_DESCRIPTION_MAX, EVENT_NAME_MAX } from '#lib/api/event-limits.js';
import type { Limits } from '#lib/api/schemas.js';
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

/** What a refused step gives the page; `values` keeps what was typed without JavaScript. */
export type WizardFailure =
	| { failure: 'invalid'; issues: DetailsIssue[]; values: DetailsValues }
	| { failure: 'limit'; issue: 'choose' | 'max'; values: { limit: string; maxPerOrder: string } }
	| { failure: 'conflict'; values?: DetailsValues }
	| { failure: 'unavailable'; values?: DetailsValues };

const Version = z.coerce.number().int().min(1);

/** The draft's version the page was read at, posted as a hidden field; null if missing or bad. */
export function readVersion(form: FormData): number | null {
	const version = Version.safeParse(text(form, 'version'));
	return version.success ? version.data : null;
}
