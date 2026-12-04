import { json } from '@sveltejs/kit';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { notifierOriginFor } from '#lib/server/notifier-instance.js';
import { notifierSocketUrl } from '#lib/server/notifier-url.js';
import type { RequestHandler } from './$types';

const NO_STORE = { 'cache-control': 'no-store' };

/**
 * Trades the buyer's session for a single-use notifier ticket and answers with the socket URL
 * that carries it. The ticket is minted on demand, by the page's script: it never sits in the
 * page's HTML, a cache or this app's logs. The guard (hooks) admits signed-in buyers only.
 */
export const POST: RequestHandler = async ({ locals, fetch, url }) => {
	if (!locals.session) return json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });
	const ticket = await gatewayFor(fetch).wsTicket(locals.session.token);
	if (!ticket.ok) {
		const status = ticket.error.kind === 'unauthorized' ? 401 : 503;
		return json({ error: ticket.error.code }, { status, headers: NO_STORE });
	}
	return json(
		{
			url: notifierSocketUrl(notifierOriginFor(url), ticket.value.ticket),
			expiresInMs: ticket.value.expiresInMs
		},
		{ headers: NO_STORE }
	);
};
