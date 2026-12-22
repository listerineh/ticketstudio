// C22's reason, shared by the dialog and the no-JavaScript page; type-free so zod stays server-side.
/** C22's reason is 1 to 500 characters (UnpublishInput; a spec pins them equal). */
export const REASON_MAX = 500;

/** Why an unpublish was refused, as the form shows it. What was typed comes back. */
export type UnpublishFailure =
	| { failure: 'invalid'; reason: string }
	| { failure: 'not_published'; reason: string }
	| { failure: 'unavailable'; reason: string };

/** Where the form posts: the unpublish page's action, with or without JavaScript. */
export const unpublishPath = (id: string) => `/admin/events/${id}/unpublish`;
