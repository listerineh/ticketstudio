// The audit log's filters and URLs, shared by the loader and the pages that link here (they
// cannot import +page.server). Kept in the URL, so they work without JavaScript (decision 6).
import { localizeHref } from '#lib/paraglide/runtime.js';
import { UUID } from '../events/filters.js';

export type AuditFilters = { event: string; business: string };

export function auditFiltersOf(url: URL): AuditFilters {
	const id = (name: string) => {
		const value = url.searchParams.get(name) ?? '';
		return UUID.test(value) ? value : '';
	};
	return { event: id('event'), business: id('business') };
}

/** The log's URL for these filters (and a cursor): blanks are left out. */
export function auditHref(filters: Partial<AuditFilters>, cursor?: string): string {
	const params = new URLSearchParams();
	if (filters.event) params.set('event', filters.event);
	if (filters.business) params.set('business', filters.business);
	if (cursor) params.set('cursor', cursor);
	return localizeHref('/admin/audit') + (params.size ? `?${params}` : '');
}
