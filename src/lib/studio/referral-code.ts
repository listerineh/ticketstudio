/**
 * The referral form's two pieces of arithmetic (F5 slice a, decisions 4 and 6), shared by the
 * page (a suggestion while the label is typed) and the BFF (one when the code is left empty,
 * which is how a page without JavaScript gets it).
 */

/** No 0/O or 1/I: a suggested code is read aloud and typed from a poster. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomSuffix(length = 3): string {
	const bytes = crypto.getRandomValues(new Uint8Array(length));
	return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/**
 * A code from the label: upper case, accents removed, anything else to `-`, cut to 14
 * characters, then `-` and three random ones: "Radio Cuenca" → `RADIO-CUENCA-K7Q`. A label with
 * no letters or digits gives `REF-` and the random part.
 */
export function suggestCode(label: string, suffix: string = randomSuffix()): string {
	const base = label
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toUpperCase()
		.replace(/[^A-Z0-9]+/g, '-')
		.replace(/^-+/, '')
		.slice(0, 14)
		.replace(/-+$/, '');
	return `${base || 'REF'}-${suffix}`;
}

/**
 * An amount typed in the event's currency, to cents: whole units with up to two decimals, a
 * point or a comma, at least one cent and below ten million. Anything else is null.
 */
export function parseMoney(text: string): number | null {
	const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(text.trim());
	if (!match) return null;
	const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
	return cents >= 1 ? cents : null;
}
