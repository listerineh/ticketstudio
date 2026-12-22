// The audit log's lists, filters and URLs, shared by the loader and the pages that link here (they
// cannot import +page.server). Kept in the URL, so they work without JavaScript (decision 6).
import { localizeHref } from '#lib/paraglide/runtime.js';
import { UUID } from '../events/filters.js';

/**
 * Each service keeps the rows of its own actions (F6 slice d, decision 9), so the log is three
 * lists: catalog's events, auth's businesses and reporting's retries. Only events filter.
 */
export type AuditList = 'events' | 'businesses' | 'retries';
export type AuditFilters = { list: AuditList; event: string; business: string };

export function auditFiltersOf(url: URL): AuditFilters {
	const chosen = url.searchParams.get('list');
	const list = chosen === 'businesses' || chosen === 'retries' ? chosen : 'events';
	const id = (name: string) => {
		const value = url.searchParams.get(name) ?? '';
		return list === 'events' && UUID.test(value) ? value : '';
	};
	return { list, event: id('event'), business: id('business') };
}

/** The log's URL for this list and filters (and a cursor): blanks and the first list are left out. */
export function auditHref(filters: Partial<AuditFilters>, cursor?: string): string {
	const params = new URLSearchParams();
	if (filters.list && filters.list !== 'events') params.set('list', filters.list);
	if (filters.event) params.set('event', filters.event);
	if (filters.business) params.set('business', filters.business);
	if (cursor) params.set('cursor', cursor);
	return localizeHref('/admin/audit') + (params.size ? `?${params}` : '');
}
