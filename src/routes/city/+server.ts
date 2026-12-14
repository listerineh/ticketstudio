import { redirect } from '@sveltejs/kit';
import { CITY_COOKIE, CITY_MAX_AGE, cityChoice, cityReturn } from '#lib/discovery/city.js';
import type { RequestHandler } from './$types';

/**
 * The city picker (D2): a plain form, so it works without JavaScript. The choice is kept in a
 * cookie for the next visit and put in the URL of the list the buyer lands on.
 */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const form = await request.formData();
	const choice = cityChoice(form.get('city')?.toString());
	if (choice)
		cookies.set(CITY_COOKIE, choice, {
			path: '/',
			maxAge: CITY_MAX_AGE,
			sameSite: 'lax',
			httpOnly: true
		});
	redirect(303, cityReturn(form.get('return')?.toString(), choice ?? 'all'));
};
