/**
 * What the referral page's create form posts (F5 slice a, a4): plain fields, so it works
 * without JavaScript. Read here into C16's input and checked against its own schema; every
 * field that is wrong is named at once, and what was typed comes back with them.
 */
import { type Discount, ReferralInput } from '#lib/api/schemas.js';
import { parseMoney, suggestCode } from '#lib/studio/referral-code.js';

export type ReferralFormField = 'label' | 'code' | 'discount' | 'amount' | 'percent' | 'maxTickets';
export type DiscountKind = 'none' | 'fixed' | 'percent';

export type ReferralFormValues = {
	label: string;
	code: string;
	discount: DiscountKind;
	amount: string;
	percent: string;
	maxTickets: string;
};

export type ReferralFormResult =
	| { ok: true; input: ReferralInput; suggested: boolean; values: ReferralFormValues }
	| { ok: false; fields: ReferralFormField[]; values: ReferralFormValues };

const kinds: readonly string[] = ['none', 'fixed', 'percent'];

/**
 * `suggest` makes a code from the label (decision 4); tests pin it. It runs when no code was
 * posted (a page without JavaScript), or when `again` asks for a new one because the last
 * suggestion was taken. A code the page suggested is posted with `suggested=1`, so the BFF may
 * replace it; a code the business typed is never replaced.
 */
export function readReferralForm(
	form: FormData,
	suggest: (label: string) => string = suggestCode,
	again = false
): ReferralFormResult {
	const text = (key: string) => form.get(key)?.toString() ?? '';
	const kind = text('discount');
	const values: ReferralFormValues = {
		label: text('label'),
		code: text('code').trim().toUpperCase(),
		discount: (kinds.includes(kind) ? kind : 'none') as DiscountKind,
		amount: text('amount').trim(),
		percent: text('percent').trim(),
		maxTickets: text('maxTickets').trim()
	};
	const fields = new Set<ReferralFormField>();
	if (!kinds.includes(kind)) fields.add('discount');

	let discount: Discount | null = null;
	if (values.discount === 'fixed') {
		const cents = parseMoney(values.amount);
		if (cents === null) fields.add('amount');
		else discount = { kind: 'fixed', amountCents: cents };
	} else if (values.discount === 'percent') {
		const percent = /^\d{1,3}$/.test(values.percent) ? Number(values.percent) : NaN;
		if (!(percent >= 1 && percent <= 100)) fields.add('percent');
		else discount = { kind: 'percent', percent };
	}

	let maxTickets: number | null = null;
	if (values.maxTickets) {
		const cap = /^\d{1,6}$/.test(values.maxTickets) ? Number(values.maxTickets) : 0;
		if (cap < 1) fields.add('maxTickets');
		else maxTickets = cap;
	}

	const generate = values.code === '' || (again && form.get('suggested') === '1');
	const suggested = generate || form.get('suggested') === '1';
	const parsed = ReferralInput.safeParse({
		code: generate ? suggest(values.label.trim()) : values.code,
		label: values.label,
		discount,
		maxTickets
	});
	if (!parsed.success)
		for (const issue of parsed.error.issues) {
			const head = issue.path[0];
			// A suggestion is always valid; a bad one would come from a bad label, said there.
			if (head === 'label' || (head === 'code' && !suggested)) fields.add(head);
		}
	if (fields.size > 0 || !parsed.success) return { ok: false, fields: [...fields], values };
	return { ok: true, input: parsed.data, suggested, values };
}
