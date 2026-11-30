import { type Handle, type ServerInit, sequence } from '@sveltejs/kit/hooks';
import { MOCK_GATEWAY } from '$app/env/private';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { THEME_COOKIE, parseTheme, themeAttribute } from '#lib/design/theme.js';
import { SESSION_COOKIE, decodeSession, endSession } from '#lib/server/session.js';

// MOCK_GATEWAY=1 (Playwright, demos) answers ticketmesh calls with the MSW mock in this
// process, so the whole app runs without the backend. Never set in production.
export const init: ServerInit = async () => {
	if (MOCK_GATEWAY) {
		const { mockGateway } = await import('./mocks/node.js');
		mockGateway.listen({ onUnhandledRequest: 'bypass' });
	}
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

// Who is signed in, for the UI. An expired or unreadable cookie is dropped here, so a page
// never shows a session the gateway would refuse.
const handleSession: Handle = ({ event, resolve }) => {
	const raw = event.cookies.get(SESSION_COOKIE);
	const session = decodeSession(raw, Math.floor(Date.now() / 1000));
	if (raw && !session) endSession(event.cookies);
	event.locals.session = session;
	return resolve(event);
};

export const handle: Handle = sequence(handleSession, handleTheme, handleParaglide);
