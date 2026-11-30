/**
 * What a gateway call returns: a value, or one of a few error kinds a page can act on. Pages
 * never see raw HTTP; they switch on `kind`.
 */
export type ApiErrorKind =
	| 'unauthorized' //  401: no session, or it expired → log in again
	| 'forbidden' //     403: signed in, but not allowed → designed 403
	| 'not_found' //     404
	| 'conflict' //      409/422: seats taken, hold no longer active, key reused…
	| 'rate_limited' //  429: wait `retryAfter` seconds
	| 'unavailable' //   5xx, timeout, network, or a response that broke the contract
	| 'invalid'; //      400/413/other 4xx: the request itself was wrong

export interface ApiError {
	kind: ApiErrorKind;
	/** HTTP status; 0 when no response arrived. */
	status: number;
	/** The backend's machine code (`seats_unavailable`, `invalid_credentials`…) or ours. */
	code: string;
	message: string;
	requestId?: string;
	details?: unknown;
	/** Seconds, from Retry-After, on 429 and 503. */
	retryAfter?: number;
}

export type Result<T> = { ok: true; value: T; status: number } | { ok: false; error: ApiError };

export const ok = <T>(value: T, status = 200): Result<T> => ({ ok: true, value, status });
export const fail = <T = never>(error: ApiError): Result<T> => ({ ok: false, error });

/** The kind for a status. The backend's `code` carries the finer reason. */
export function kindFor(status: number): ApiErrorKind {
	if (status === 401) return 'unauthorized';
	if (status === 403) return 'forbidden';
	if (status === 404) return 'not_found';
	if (status === 409 || status === 422) return 'conflict';
	if (status === 429) return 'rate_limited';
	if (status >= 500 || status === 0) return 'unavailable';
	return 'invalid';
}
