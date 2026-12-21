import { fail, redirect } from '@sveltejs/kit';
import { BusinessInput } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/** One business as the console lists it (C20). */
export type BusinessRow = { id: string; name: string; email: string; createdAt: string };

const session = (event: RequestEvent | Parameters<PageServerLoad>[0]) => {
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	return { token: event.locals.session.token, here };
};

/**
 * The console's home, Businesses (F6 slice a, A1 and A2): every business, the newest first, a
 * page at a time by identity's cursor ("Show more" is a plain link), and the form for a new one.
 * The admin layout already refused anyone who is not an admin.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const { token, here } = session(event);
	const cursor = event.url.searchParams.get('cursor') || undefined;
	const page = await gatewayFor(event.fetch).businesses(token, { cursor });
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (page.error.code === 'invalid_cursor') redirect(303, localizeHref('/admin'));
		console.error(`businesses unavailable (${page.error.code}, ${page.error.requestId})`);
		return { businesses: null, nextCursor: null, more: Boolean(cursor) };
	}
	const businesses: BusinessRow[] = page.value.items.map((b) => ({
		id: b.id,
		name: b.name,
		email: b.member.email,
		createdAt: b.createdAt
	}));
	return { businesses, nextCursor: page.value.nextCursor, more: Boolean(cursor) };
};

export type BusinessField = 'name' | 'email' | 'password';

/** Why a new business was refused. What was typed comes back, the password never. */
export type BusinessFailure =
	| { failure: 'invalid'; fields: BusinessField[]; values: { name: string; email: string } }
	| { failure: 'taken'; values: { name: string; email: string } }
	| { failure: 'unavailable'; values: { name: string; email: string } };

export const actions: Actions = {
	/**
	 * C8: a business and its first member. The rules are identity's, checked here first so every
	 * wrong field is named at once; an email that has an account is "taken", on its field.
	 */
	create: async (event) => {
		const { token, here } = session(event);
		const form = await event.request.formData();
		const text = (key: string) => form.get(key)?.toString() ?? '';
		const values = { name: text('name').trim(), email: text('email').trim() };
		const parsed = BusinessInput.safeParse({
			name: values.name,
			member: { email: values.email, password: text('password') }
		});
		if (!parsed.success) {
			const fields = new Set<BusinessField>();
			for (const issue of parsed.error.issues) {
				const [top, inner] = issue.path;
				if (top === 'name') fields.add('name');
				else if (inner === 'email') fields.add('email');
				else if (inner === 'password') fields.add('password');
			}
			return fail(400, {
				failure: 'invalid',
				fields: [...fields],
				values
			} satisfies BusinessFailure);
		}
		const created = await gatewayFor(event.fetch).createBusiness(token, parsed.data);
		if (created.ok)
			return { created: { name: created.value.name, email: created.value.member.email } };
		const e = created.error;
		if (e.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (e.code === 'email_taken')
			return fail(409, { failure: 'taken', values } satisfies BusinessFailure);
		if (e.kind === 'invalid') {
			// Identity's rules and ours agree; if they ever drift, name every field.
			return fail(400, {
				failure: 'invalid',
				fields: ['name', 'email', 'password'],
				values
			} satisfies BusinessFailure);
		}
		console.error(`business not created (${e.code}, ${e.requestId})`);
		return fail(503, { failure: 'unavailable', values } satisfies BusinessFailure);
	}
};
