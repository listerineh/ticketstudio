import { error, redirect } from '@sveltejs/kit';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import {
	REFERRAL_COOKIE,
	REFERRAL_MAX_AGE,
	VISITOR_COOKIE,
	VISITOR_MAX_AGE,
	createLinkLimiter,
	openLink
} from '#lib/server/referral-link.js';
import {
	baseLocale,
	cookieName,
	deLocalizeHref,
	isLocale,
	localizeHref
} from '#lib/paraglide/runtime.js';
import type { PageServerLoad } from './$types';

/** Decision 6: 30 links a minute per client address, per server instance. */
const limit = createLinkLimiter();

/**
 * A referral link (F5 slice b, C17): a promoter's post sends the visitor here, and they land on
 * the event's own page, with the visit counted and the code remembered for that event. Only
 * server code: the page never renders, so the link needs no JavaScript. Every answer is
 * `private, no-store`: it depends on the visitor's cookies, and each open must reach us.
 */
export const load: PageServerLoad = async ({
	params,
	request,
	cookies,
	url,
	fetch,
	getClientAddress,
	setHeaders
}) => {
	setHeaders({ 'cache-control': 'private, no-store' });

	// Decision 7: the link carries no language. /es/r/… is Spanish; a bare /r/… follows the
	// language the visitor chose before (Paraglide's cookie), else English.
	if (deLocalizeHref(url.pathname) === url.pathname) {
		const chosen = cookies.get(cookieName);
		if (chosen && chosen !== baseLocale && isLocale(chosen))
			redirect(302, localizeHref(url.pathname, { locale: chosen }));
	}

	const outcome = await openLink(
		{
			code: params.code,
			method: request.method,
			headers: request.headers,
			client: getClientAddress(),
			cookies: { visitor: cookies.get(VISITOR_COOKIE), referrals: cookies.get(REFERRAL_COOKIE) }
		},
		{ visit: gatewayFor(fetch).visitReferral, limit }
	);
	const kept = { path: '/', httpOnly: true, sameSite: 'lax' } as const;
	if (outcome.kind === 'limited') {
		setHeaders({ 'retry-after': String(outcome.retryAfter) });
		error(429, 'Too many links opened');
	}
	if (outcome.kind === 'not_found') error(404, 'Referral not found');
	if (outcome.kind === 'home') redirect(302, localizeHref('/'));
	if (outcome.visitorCookie)
		cookies.set(VISITOR_COOKIE, outcome.visitorCookie, { ...kept, maxAge: VISITOR_MAX_AGE });
	if (outcome.referralCookie)
		cookies.set(REFERRAL_COOKIE, outcome.referralCookie, { ...kept, maxAge: REFERRAL_MAX_AGE });
	redirect(302, localizeHref(`/events/${outcome.slug}`));
};
