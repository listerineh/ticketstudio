import { canUseStudio, readAccount } from '#lib/server/session.js';
import type { LayoutServerLoad } from './$types';

// Only what the UI needs: never the token. Reads nothing from the URL, so client navigation
// re-runs it only after an action (log in, log out) invalidates it.
export const load: LayoutServerLoad = ({ locals, cookies }) => ({
	theme: locals.theme,
	user: locals.session
		? {
				id: locals.session.userId,
				roles: locals.session.roles,
				studio: canUseStudio(locals.session.roles),
				// My tickets is a buyer's (the /orders guard says the same).
				tickets: locals.session.roles.includes('buyer'),
				// Shown in the bar from 1024 px (desktop pass a4, P2); absent on an older session.
				email: readAccount(cookies)
			}
		: null
});
