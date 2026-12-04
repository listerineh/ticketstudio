/**
 * Who may use which area. Enforced in two places that share these rules:
 * - hooks.server.ts, on every request: no session → log in (with `next`); no access → 403 for
 *   form actions, endpoints and anything that is not a page view;
 * - each area's +layout.server.ts, for page views, so the visitor gets the designed 403.
 * The ticketmesh sidecars still check every gateway call: these guards shape the UI and stop
 * requests early, they are not the only check.
 */
import type { Role } from '#lib/api/schemas.js';
import { canUseStudio } from './session.js';

export interface AreaRule {
	/** Path prefix without the language (`/studio` covers `/es/studio/...`). */
	prefix: string;
	allows: (roles: readonly Role[]) => boolean;
}

export const AREAS: readonly AreaRule[] = [
	{ prefix: '/studio', allows: canUseStudio },
	{ prefix: '/admin', allows: (roles) => roles.includes('admin') },
	// Paying is a buyer's: ticketmesh refuses orders from other roles anyway.
	{ prefix: '/checkout', allows: (roles) => roles.includes('buyer') },
	{ prefix: '/orders', allows: (roles) => roles.includes('buyer') }
];

export type Access = 'public' | 'allowed' | 'login' | 'forbidden';

export function areaFor(path: string): AreaRule | undefined {
	return AREAS.find((a) => path === a.prefix || path.startsWith(`${a.prefix}/`));
}

/** The decision for a path (already without its language prefix) and the visitor's roles. */
export function access(path: string, roles: readonly Role[] | null): Access {
	const area = areaFor(path);
	if (!area) return 'public';
	if (!roles) return 'login';
	return area.allows(roles) ? 'allowed' : 'forbidden';
}
