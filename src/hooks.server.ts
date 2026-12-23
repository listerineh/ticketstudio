import { redirect } from '@sveltejs/kit';
import { type Handle, type ServerInit, sequence } from '@sveltejs/kit/hooks';
import {
	MOCK_ACCESS_TTL_SECONDS,
	MOCK_GATEWAY,
	MOCK_HOLD_TTL_SECONDS,
	MOCK_NOTIFIER_PORT,
	MOCK_PAYMENTS_PORT
} from '$app/env/private';
import { deLocalizeHref, getTextDirection, localizeHref } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { THEME_COOKIE, parseTheme, themeAttribute } from '#lib/design/theme.js';
import { access } from '#lib/server/guards.js';
import { loginRedirect } from '#lib/server/session.js';
import { resumeSession } from '#lib/server/refresh.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { notifierOriginFor } from '#lib/server/notifier-instance.js';
import { allowConnect, allowSource, showsMap } from '#lib/server/notifier-url.js';
import { paysThere } from '#lib/server/payment-link.js';
import { paymentsOrigin } from '#lib/server/payments-instance.js';
import { OSM_TILE_ORIGIN } from '#lib/components/map-pin/geo.js';

// MOCK_GATEWAY=1 (Playwright, demos) answers ticketmesh calls with the MSW mock in this
// process, so the whole app runs without the backend. Never set in production.
// Dev reloads re-run init in the same process. MSW refuses a second listen, and a server left
// from before a reload keeps the old handlers, so the previous one is closed and a fresh one
// (with the current handlers) takes over.
// The mock's notifier socket and its sample payment page are real servers (the browser goes to
// them), closed and opened again the same way.
const MOCK = Symbol.for('ticketstudio.mockGateway');
const MOCK_SOCKET = Symbol.for('ticketstudio.mockNotifier');
const MOCK_PAYMENTS = Symbol.for('ticketstudio.mockPayments');

export const init: ServerInit = async () => {
	if (!MOCK_GATEWAY) return;
	const global = globalThis as {
		[MOCK]?: { close(): void };
		[MOCK_SOCKET]?: { close(): Promise<void> };
		[MOCK_PAYMENTS]?: { close(): Promise<void> };
	};
	global[MOCK]?.close();
	await global[MOCK_SOCKET]?.close();
	await global[MOCK_PAYMENTS]?.close();
	const [
		{ setupServer },
		{ handlers },
		{ startNotifierSocket },
		{ startPaymentPage },
		{ resetHolds },
		{ resetAccounts }
	] = await Promise.all([
		import('msw/node'),
		import('./mocks/handlers.js'),
		import('./mocks/notifier-socket.js'),
		import('./mocks/payments.js'),
		import('./mocks/holds.js'),
		import('./mocks/accounts.js')
	]);
	resetHolds({ ttlMs: MOCK_HOLD_TTL_SECONDS * 1000 });
	resetAccounts({ accessTtlSeconds: MOCK_ACCESS_TTL_SECONDS });
	const server = setupServer(...handlers);
	server.listen({ onUnhandledRequest: 'bypass' });
	global[MOCK] = server;
	global[MOCK_SOCKET] = await startNotifierSocket(MOCK_NOTIFIER_PORT);
	global[MOCK_PAYMENTS] = await startPaymentPage(MOCK_PAYMENTS_PORT);
};

const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		return resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
			}
		);
	});

// The theme is decided before the first byte, so the page never flashes the wrong one.
const handleTheme: Handle = ({ event, resolve }) => {
	const theme = parseTheme(event.cookies.get(THEME_COOKIE));
	event.locals.theme = theme;
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%theme%', themeAttribute(theme))
	});
};

// Who is signed in, for the UI. An access token with under a minute left is renewed first
// (refresh.ts); an expired or unreadable cookie is dropped, so a page never shows a session the
// gateway would refuse.
const handleSession: Handle = async ({ event, resolve }) => {
	event.locals.session = await resumeSession(
		event.cookies,
		(token) => gatewayFor(event.fetch).refresh(token),
		Math.floor(Date.now() / 1000)
	);
	return resolve(event);
};

// Guarded areas (guards.ts). Runs inside Paraglide, so the login link is in the page's language.
// A page view that is forbidden goes on to the area's layout, which renders the designed 403;
// everything else (form actions, endpoints) is refused here.
const handleGuard: Handle = ({ event, resolve }) => {
	const path = deLocalizeHref(event.url.pathname);
	const decision = access(path, event.locals.session?.roles ?? null);
	if (decision === 'login') {
		redirect(
			303,
			loginRedirect(localizeHref('/auth/login'), event.url.pathname + event.url.search)
		);
	}
	if (decision === 'forbidden') {
		const pageView =
			event.request.method === 'GET' &&
			(event.isDataRequest || (event.request.headers.get('accept') ?? '').includes('text/html'));
		if (!pageView) return new Response('Forbidden', { status: 403 });
	}
	return resolve(event);
};

// Headers SvelteKit's CSP (vite.config.ts) does not set, and the one origin it cannot know.
const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	// Pages may open the notifier's socket (the order page, c4): its origin joins connect-src.
	// The venue pages' map shows OpenStreetMap's tiles (F4 b3): only there, that origin joins
	// img-src; every other page keeps the static policy's images.
	// Checkout's Pay is a form whose answer sends the buyer to the provider (F7): browsers check
	// form-action on that redirect too, so there, and only there, its origin joins.
	const csp = response.headers.get('content-security-policy');
	if (csp) {
		const connect = allowConnect(csp, notifierOriginFor(event.url));
		response.headers.set(
			'content-security-policy',
			showsMap(event.route.id)
				? allowSource(connect, 'img-src', OSM_TILE_ORIGIN)
				: paysThere(event.route.id)
					? allowSource(connect, 'form-action', paymentsOrigin)
					: connect
		);
	}
	response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	response.headers.set('x-content-type-options', 'nosniff');
	// Location stays possible for "near me" (phase 2), only from this site; the rest is off.
	response.headers.set(
		'permissions-policy',
		'camera=(), microphone=(), payment=(), usb=(), geolocation=(self), interest-cohort=()'
	);
	return response;
};

export const handle: Handle = sequence(
	handleSecurityHeaders,
	handleSession,
	handleTheme,
	handleParaglide,
	handleGuard
);
