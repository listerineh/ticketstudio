import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { endSession } from '#lib/server/session.js';
import type { RequestHandler } from './$types';

// POST only: a link or a prefetch must never sign anyone out. ticketmesh has no token
// revocation yet, so ending the session means forgetting the token here.
export const POST: RequestHandler = ({ cookies }) => {
	endSession(cookies);
	redirect(303, localizeHref('/'));
};
