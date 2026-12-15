import { describe, expect, it } from 'vitest';
import { readReferralForm } from './referral-form.js';

const post = (fields: Record<string, string>) => {
	const form = new FormData();
	for (const [k, v] of Object.entries(fields)) form.set(k, v);
	return form;
};
const suggest = (label: string) => `${label.toUpperCase()}-K7Q`;

describe('the referral form (a4)', () => {
	it('a code with no discount and no cap', () => {
		expect(readReferralForm(post({ label: ' Radio ', code: 'radio-1', discount: 'none' }))).toEqual(
			{
				ok: true,
				input: { code: 'RADIO-1', label: 'Radio', discount: null, maxTickets: null },
				suggested: false,
				values: {
					label: ' Radio ',
					code: 'RADIO-1',
					discount: 'none',
					amount: '',
					percent: '',
					maxTickets: ''
				}
			}
		);
	});

	it('an empty code is suggested from the label', () => {
		const read = readReferralForm(post({ label: 'Radio', code: ' ', discount: 'none' }), suggest);
		expect(read.ok && [read.input.code, read.suggested]).toEqual(['RADIO-K7Q', true]);
	});

	it('a code the page suggested may be replaced; a typed one never is', () => {
		const shown = post({ label: 'Radio', code: 'RADIO-AAA', suggested: '1', discount: 'none' });
		const first = readReferralForm(shown, suggest);
		expect(first.ok && [first.input.code, first.suggested]).toEqual(['RADIO-AAA', true]);
		const again = readReferralForm(shown, suggest, true);
		expect(again.ok && again.input.code).toBe('RADIO-K7Q');
		const typed = readReferralForm(
			post({ label: 'Radio', code: 'MINE', discount: 'none' }),
			suggest,
			true
		);
		expect(typed.ok && [typed.input.code, typed.suggested]).toEqual(['MINE', false]);
	});

	it('a fixed amount in cents, a percentage, a cap', () => {
		const fixed = readReferralForm(
			post({ label: 'A', code: 'ABCD', discount: 'fixed', amount: '5,50', maxTickets: '20' })
		);
		expect(fixed.ok && [fixed.input.discount, fixed.input.maxTickets]).toEqual([
			{ kind: 'fixed', amountCents: 550 },
			20
		]);
		// The other kind's field is ignored, as a page without JavaScript posts both.
		const percent = readReferralForm(
			post({ label: 'A', code: 'ABCD', discount: 'percent', percent: '100', amount: 'x' })
		);
		expect(percent.ok && percent.input.discount).toEqual({ kind: 'percent', percent: 100 });
	});

	it('names every wrong field at once and keeps what was typed', () => {
		const read = readReferralForm(
			post({ label: '', code: 'ab', discount: 'percent', percent: '101', maxTickets: '0' })
		);
		expect(read).toEqual({
			ok: false,
			fields: ['percent', 'maxTickets', 'code', 'label'],
			values: {
				label: '',
				code: 'AB',
				discount: 'percent',
				amount: '',
				percent: '101',
				maxTickets: '0'
			}
		});
		const fixed = readReferralForm(
			post({ label: 'A', code: 'ABCD', discount: 'fixed', amount: '0' })
		);
		expect(!fixed.ok && fixed.fields).toEqual(['amount']);
		const kind = readReferralForm(post({ label: 'A', code: 'ABCD', discount: 'free' }));
		expect(!kind.ok && kind.fields).toEqual(['discount']);
	});
});
