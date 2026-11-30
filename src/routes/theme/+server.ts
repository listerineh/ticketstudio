import { redirect } from '@sveltejs/kit';
import { THEME_COOKIE, THEME_MAX_AGE, parseTheme, returnPath } from '#lib/design/theme.js';
import type { RequestHandler } from './$types';

/**
 * The theme switch without JavaScript: the footer's form posts here, the cookie is set and the
 * visitor lands back on the same page, already in the new theme. With JavaScript the switch
 * writes the cookie itself and never calls this.
 */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const form = await request.formData();
	const theme = parseTheme(form.get('theme')?.toString());
	if (theme === 'system') cookies.delete(THEME_COOKIE, { path: '/' });
	else
		cookies.set(THEME_COOKIE, theme, {
			path: '/',
			maxAge: THEME_MAX_AGE,
			sameSite: 'lax',
			httpOnly: false
		});
	redirect(303, returnPath(form.get('return')?.toString()));
};
