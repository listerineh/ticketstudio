/**
 * A new event's slug, the BFF's to make (F3 slice d): the name in lowercase ASCII words, then a
 * short random suffix, so two events of the same name do not collide and the link reads well
 * (`noche-de-cumbia-4k2p`). Fixed at creation: renaming the event keeps its link.
 */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const SUFFIX = 4;
const STEM_MAX = 60;

export function slugStem(name: string): string {
	const stem = name
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.slice(0, STEM_MAX)
		.replace(/^-+|-+$/g, '');
	return stem || 'event';
}

export function eventSlug(name: string, random: (n: number) => Uint8Array = randomBytes): string {
	const suffix = [...random(SUFFIX)].map((b) => ALPHABET[b % ALPHABET.length]).join('');
	return `${slugStem(name)}-${suffix}`;
}

function randomBytes(n: number): Uint8Array {
	return crypto.getRandomValues(new Uint8Array(n));
}
