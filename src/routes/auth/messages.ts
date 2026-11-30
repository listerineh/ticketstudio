import { m } from '#lib/paraglide/messages.js';
import type { AuthError } from '#lib/server/auth-errors.js';

/** The visitor-facing sentence for each auth error. */
export const authMessage: Record<AuthError, () => string> = {
	missing: m.auth_error_missing,
	credentials: m.auth_error_credentials,
	email: m.auth_error_email,
	password: m.auth_error_password,
	taken: m.auth_error_taken,
	unavailable: m.auth_error_unavailable,
	rate_limited: m.auth_error_rate_limited
};
