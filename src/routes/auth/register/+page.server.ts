import { fail, redirect } from '@sveltejs/kit';
import { Credentials } from '#lib/api/schemas.js';
import { returnPath } from '#lib/design/theme.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { authFailure } from '#lib/server/auth-errors.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { startSession } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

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

		// The same rules identity applies, checked here first so the visitor hears about both
		// fields at once and the gateway only sees well-formed requests.
		const parsed = Credentials.safeParse({ email, password });
		if (!parsed.success) {
			const fields = new Set(parsed.error.issues.map((i) => i.path[0]));
			return fail(400, {
				email,
				emailError: fields.has('email'),
				passwordError: fields.has('password'),
				error: undefined
			});
		}

		const gateway = gatewayFor(fetch);
		const registered = await gateway.register(parsed.data);
		if (!registered.ok) {
			const { status, error } = authFailure(registered.error, 'email');
			return fail(status, { email, emailError: false, passwordError: false, error });
		}

		// Signed in straight away: the visitor came to buy, not to log in twice.
		const token = await gateway.token(parsed.data);
		if (!token.ok)
			redirect(303, `${localizeHref('/auth/login')}?next=${encodeURIComponent(next ?? '')}`);
		startSession(
			cookies,
			token.value.access_token,
			token.value.expires_in,
			Math.floor(Date.now() / 1000)
		);
		redirect(303, destination(next));
	}
};
