// The events list's filters and URLs, shared by the loader and the page (the page cannot import
// +page.server). Read from the URL, so the search works without JavaScript (decision 6).
import type { EventStatus } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';

/** The list's filters, read from the URL so they work without JavaScript (decision 6). */
export type AdminEventFilters = { status: EventStatus | ''; q: string; business: string };

// Type-only imports: the page loads this module, and zod stays out of the browser.
const STATUSES: readonly EventStatus[] = ['draft', 'published', 'cancelled'];
/** C21's `q` is 1 to 80 characters (ADMIN_EVENT_QUERY; a spec pins them equal). */
export const QUERY_MAX = 80;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function filtersOf(url: URL): AdminEventFilters {
	const status = url.searchParams.get('status') ?? '';
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, QUERY_MAX);
	const business = url.searchParams.get('business') ?? '';
	return {
		status: (STATUSES as readonly string[]).includes(status) ? (status as EventStatus) : '',
		q,
		business: UUID.test(business) ? business : ''
	};
}

/** The list's URL for these filters (and a cursor): blanks are left out. */
export function listHref(filters: AdminEventFilters, cursor?: string): string {
	const params = new URLSearchParams();
	if (filters.status) params.set('status', filters.status);
	if (filters.q) params.set('q', filters.q);
	if (filters.business) params.set('business', filters.business);
	if (cursor) params.set('cursor', cursor);
	return localizeHref('/admin/events') + (params.size ? `?${params}` : '');
}
