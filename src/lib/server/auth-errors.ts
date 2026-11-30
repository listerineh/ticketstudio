import type { ApiError } from '#lib/api/result.js';

/** What an auth form can tell the visitor. Never which half of the credentials was wrong. */
export type AuthError =
	'missing' | 'credentials' | 'email' | 'password' | 'taken' | 'unavailable' | 'rate_limited';

/** The HTTP status the form answers with, and the message key, for a gateway error. */
export function authFailure(
	error: ApiError,
	fallback: AuthError
): { status: number; error: AuthError } {
	if (error.kind === 'unavailable') return { status: 503, error: 'unavailable' };
	if (error.kind === 'rate_limited') return { status: 429, error: 'rate_limited' };
	if (error.code === 'email_taken') return { status: 409, error: 'taken' };
	return { status: 400, error: fallback };
}
