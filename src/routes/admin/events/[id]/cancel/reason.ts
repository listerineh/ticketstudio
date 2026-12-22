// C23's form as its page and action share it; type-free so zod stays server-side.
/** Why a cancel was refused, as the form shows it. What was typed comes back. */
export type CancelFailure = {
	failure: 'invalid' | 'not_cancellable' | 'unavailable';
	/** The fields to correct, when it is `invalid`. */
	fields: ('reason' | 'name')[];
	reason: string;
	name: string;
};

export const cancelPath = (id: string) => `/admin/events/${id}/cancel`;

/**
 * The typed name against the event's: spaces at the ends ignored, and those a page shows as one;
 * accents compared as they look, however the keyboard wrote them.
 */
export const sameName = (typed: string, name: string) => plain(typed) === plain(name);
const plain = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ');
