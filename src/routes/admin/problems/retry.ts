// The retry's form and the page's URLs, shared by the loader, the action and the page (which
// cannot import +page.server). Type-free, so zod stays server-side.
import { localizeHref } from '#lib/paraglide/runtime.js';

/**
 * Why a retry was refused. One that can be sent again comes back on its own problem's form, with
 * what was typed; the others are about a problem that left the list.
 */
export type RetryFailure =
	| { failure: 'invalid' | 'unavailable'; id: string; reason: string }
	| { failure: 'already_retried' | 'gone' };

export const problemsHref = (cursor = '') =>
	localizeHref('/admin/problems') + (cursor ? `?${new URLSearchParams({ cursor })}` : '');

/** Where a problem's form posts: the page it is on, at its row, so a refusal is in view. */
export const retryAction = (id: string, cursor: string) =>
	`?/retry${cursor ? `&${new URLSearchParams({ cursor })}` : ''}#${id}`;
