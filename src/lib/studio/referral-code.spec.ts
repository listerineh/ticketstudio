import { describe, expect, it } from 'vitest';
import { ReferralCode } from '#lib/api/schemas.js';
import { parseMoney, randomSuffix, suggestCode } from './referral-code.js';

describe('a suggested referral code (decision 4)', () => {
	it.each([
		['Radio Cuenca', 'RADIO-CUENCA-K7Q'],
		['  Ñandú  & Café!! ', 'NANDU-CAFE-K7Q'],
		['A very long promoter name', 'A-VERY-LONG-PR-K7Q'],
		['A very long-', 'A-VERY-LONG-K7Q'],
		['¿?', 'REF-K7Q'],
		['x', 'X-K7Q']
	])('%s → %s', (label, code) => {
		expect(suggestCode(label, 'K7Q')).toBe(code);
		expect(ReferralCode.safeParse(code).success).toBe(true);
	});

	it('the random part is three readable characters, never 0, O, 1 or I', () => {
		for (let i = 0; i < 200; i++) expect(randomSuffix()).toMatch(/^[A-HJ-NP-Z2-9]{3}$/);
		expect(ReferralCode.safeParse(suggestCode('Instagram')).success).toBe(true);
	});
});

describe('an amount typed in the event’s currency (decision 6)', () => {
	it.each([
		['5', 500],
		['5.5', 550],
		['5,50', 550],
		[' 12.05 ', 1205],
		['0.01', 1]
	])('%s is %d cents', (text, cents) => expect(parseMoney(text)).toBe(cents));

	it.each(['', '0', '0.00', '-5', '5.555', '1e3', '$5', '5.', '12345678'])(
		'%s is refused',
		(text) => expect(parseMoney(text)).toBeNull()
	);
});
