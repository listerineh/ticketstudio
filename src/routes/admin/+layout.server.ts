import { error } from '@sveltejs/kit';
import { access } from '#lib/server/guards.js';
import type { LayoutServerLoad } from './$types';

// hooks.server.ts already sent anonymous visitors to log in and refused forbidden actions;
// this turns a forbidden page view into the designed 403, as the Studio's layout does.
export const load: LayoutServerLoad = ({ locals }) => {
	if (access('/admin', locals.session?.roles ?? null) !== 'allowed') error(403, 'forbidden');
};
