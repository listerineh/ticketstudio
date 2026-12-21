import { m } from '#lib/paraglide/messages.js';
import { canUseStudio, readAccount } from '#lib/server/session.js';
import type { ShellLabels } from '#lib/components/shell/labels.js';
import type { LayoutServerLoad } from './$types';

// Only what the UI needs: never the token. Reads nothing from the URL, so client navigation
// re-runs it only after an action (log in, log out) invalidates it.
export const load: LayoutServerLoad = ({ locals, cookies }) => ({
	theme: locals.theme,
	// The footer's sample-data note, rendered here so its two long translations stay out of the
	// JavaScript every route ships (desktop pass a5). A language switch reloads the page.
	notice: m.home_sample_notice(),
	// The shell's fixed labels, for the same reason (see ShellLabels).
	shell: {
		menu: m.nav_menu(),
		close: m.nav_close(),
		account: m.nav_account(),
		boxOffice: m.nav_box_office(),
		business: m.footer_business(),
		back: m.footer_box_office(),
		language: m.language_label(),
		theme: m.theme_label(),
		light: m.theme_light(),
		dark: m.theme_dark(),
		system: m.theme_system(),
		login: m.auth_login(),
		logout: m.auth_logout(),
		builtBy: m.built_by(),
		poweredBy: m.powered_by()
	} satisfies ShellLabels,
	user: locals.session
		? {
				id: locals.session.userId,
				roles: locals.session.roles,
				studio: canUseStudio(locals.session.roles),
				// The admin console (F6) and, for an admin who is also a member, the link back.
				admin: locals.session.roles.includes('admin'),
				business: locals.session.roles.includes('business'),
				// My tickets is a buyer's (the /orders guard says the same).
				tickets: locals.session.roles.includes('buyer'),
				// Shown in the bar from 1024 px (desktop pass a4, P2); absent on an older session.
				email: readAccount(cookies)
			}
		: null
});
