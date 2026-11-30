import { fail, redirect } from '@sveltejs/kit';
import { returnPath } from '#lib/design/theme.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { authFailure } from '#lib/server/auth-errors.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { startSession } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

/** `next` is a path on this site, or the home page in the visitor's language. */
const destination = (next: string | null | undefined) =>
	next ? returnPath(next) : localizeHref('/');

export const load: PageServerLoad = ({ locals, url }) => {
	const next = url.searchParams.get('next');
	if (locals.session) redirect(303, destination(next));
	return { next };
};

export const actions: Actions = {
	default: async ({ request, cookies, fetch }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('password') ?? '');
		const next = form.get('next')?.toString();
		if (!email || !password) return fail(400, { email, error: 'missing' as const });

		const result = await gatewayFor(fetch).token({ email, password });
		if (!result.ok) {
			const { status, error } = authFailure(result.error, 'credentials');
			return fail(status, { email, error });
		}
		startSession(
			cookies,
			result.value.access_token,
			result.value.expires_in,
			Math.floor(Date.now() / 1000)
		);
		redirect(303, destination(next));
	}
};
