import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * The event page itself only needs the layout's data. Links from before the seat picker had
 * its own route (`?section=`) move there, with their pick.
 */
export const load: PageServerLoad = ({ url }) => {
	const section = url.searchParams.get('section');
	if (!section) return;
	const to = new URL(`${url.pathname.replace(/\/$/, '')}/${encodeURIComponent(section)}`, url);
	const seats = url.searchParams.get('seats');
	if (seats) to.searchParams.set('seats', seats);
	redirect(308, to.pathname + to.search);
};
