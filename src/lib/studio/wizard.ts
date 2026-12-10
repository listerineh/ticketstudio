/**
 * The event wizard's rules (T5, F3 slice d): its steps in order, which of them a draft has
 * finished, and the date a business types, read as Ecuador's time. Pure, so the server, the
 * pages and the tests share one answer.
 */
import type { EventDraft } from '#lib/api/schemas.js';
import { EVENT_TIME_ZONE } from '#lib/format.js';

import { WIZARD_STEPS, type WizardStep } from '../../params/index.js';

// The steps live with the route matcher, which the build loads without this app's aliases.
export { WIZARD_STEPS, isWizardStep, type WizardStep } from '../../params/index.js';

/** The Studio's purchase limit (SPEC T5): one per account, or 1 to 10 per order; catalog allows 50. */
export const STUDIO_MAX_PER_ORDER = 10;

/** The draft fields each step fills in; the details are there from the first save. */
type Draftish = Pick<EventDraft, 'venue' | 'seatMap' | 'limits'>;

const priced = (draft: Draftish) => {
	const map = draft.seatMap;
	if (!map) return false;
	// A v1 map's sections carry their price by contract; a v2 block may still lack one.
	return 'blocks' in map ? map.blocks.every((b) => b.priceCents !== undefined) : true;
};

/** Whether a step is finished. The review is never "done": it is where the steps meet. */
export function stepDone(draft: Draftish, step: WizardStep): boolean {
	switch (step) {
		case 'details':
			return true;
		case 'layout':
			return Boolean(draft.venue && draft.seatMap);
		case 'prices':
			return priced(draft);
		case 'limit':
			return Boolean(draft.limits);
		case 'review':
			return false;
	}
}

/** Where a draft resumes: its first unfinished step, or the review when the rest are done. */
export function firstUnfinished(draft: Draftish): WizardStep {
	return WIZARD_STEPS.find((s) => s !== 'review' && !stepDone(draft, s)) ?? 'review';
}

/** The step after this one; the review is last. */
export function nextStep(step: WizardStep): WizardStep {
	return WIZARD_STEPS[Math.min(WIZARD_STEPS.indexOf(step) + 1, WIZARD_STEPS.length - 1)];
}

/**
 * Ecuador's offset from UTC. Mainland Ecuador keeps −05:00 all year (no daylight saving since
 * 1993), so a typed date and time map to one instant. `EVENT_TIME_ZONE` says the same for display.
 */
const ECUADOR_OFFSET = '-05:00';

/** "2027-03-06" and "20:30", typed in Ecuador, as the ISO instant catalog stores; null if not a real date. */
export function startsAtFrom(date: string, time: string): string | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
	const instant = new Date(`${date}T${time}:00${ECUADOR_OFFSET}`);
	if (Number.isNaN(instant.getTime())) return null;
	// `new Date` rolls 2027-02-30 over to March: refuse what does not read back the same.
	return localParts(instant.toISOString()).date === date ? instant.toISOString() : null;
}

/** The other way: an instant as the date and time a business in Ecuador would type. */
export function localParts(iso: string): { date: string; time: string } {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: EVENT_TIME_ZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(new Date(iso));
	const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
	return {
		date: `${get('year')}-${get('month')}-${get('day')}`,
		time: `${get('hour')}:${get('minute')}`
	};
}
