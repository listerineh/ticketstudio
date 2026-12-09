/**
 * Where the browser opens the notifier's WebSocket (C6 live order status). The ticket rides in
 * the query string, so only the BFF composes the full URL and only after minting the ticket.
 * - ticketmesh: the gateway itself (`http` becomes `ws`, `https` becomes `wss`);
 * - the mock: its socket beside the app, on the page's own host.
 */
export const NOTIFIER_PATH = '/v1/notifications/ws';

export function notifierOrigin(
	gatewayUrl: string,
	mock: { port: number; host: string } | null
): string {
	if (mock) return `ws://${mock.host}:${mock.port}`;
	const url = new URL(gatewayUrl);
	return `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`;
}

export const notifierSocketUrl = (origin: string, ticket: string) =>
	`${origin}${NOTIFIER_PATH}?ticket=${encodeURIComponent(ticket)}`;

/** An event's public channel (C3): anonymous, so no ticket; the page may compose it itself. */
export const eventChannelUrl = (origin: string, eventId: string) =>
	`${origin}/v1/notifications/events/${encodeURIComponent(eventId)}/ws`;

/**
 * Lets pages reach the notifier: SvelteKit writes the CSP from static config (vite.config.ts),
 * while the gateway's address is known only at run time. Adds the origin to `connect-src` and
 * nothing else; a policy without that directive is left alone.
 */
export function allowConnect(policy: string, origin: string): string {
	return policy
		.split(';')
		.map((d) => {
			const directive = d.trim();
			return directive.startsWith('connect-src ') && !directive.split(' ').includes(origin)
				? `${directive} ${origin}`
				: directive;
		})
		.join('; ');
}
