/** The visitor's theme choice. `system` (no cookie) lets the browser follow the OS. */
export type Theme = 'light' | 'dark' | 'system';

export const THEMES: readonly Theme[] = ['light', 'dark', 'system'];
export const THEME_COOKIE = 'theme';
/** A year: a theme is a standing preference, not a session. */
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;

/** Reads the cookie value; anything unexpected falls back to following the system. */
export function parseTheme(value: string | null | undefined): Theme {
	return value === 'light' || value === 'dark' ? value : 'system';
}

/**
 * The value written into <html data-theme="…"> on the server. An empty value matches neither
 * theme selector in tokens.css, so `color-scheme: light dark` follows the OS with no script.
 */
export function themeAttribute(theme: Theme): string {
	return theme === 'system' ? '' : theme;
}

/**
 * The cookie as the browser writes it (document.cookie) when JavaScript is on: the switch
 * then costs no request. `system` expires the cookie instead of storing a value.
 */
export function themeCookie(theme: Theme): string {
	const value = theme === 'system' ? '' : theme;
	const maxAge = theme === 'system' ? 0 : THEME_MAX_AGE;
	return `${THEME_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

/**
 * Where to send the visitor back after the no-JavaScript switch: only a path on this site,
 * never another origin (`//evil.example`, `/\evil.example`) or a scheme.
 */
export function returnPath(value: string | null | undefined): string {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\'))
		return '/';
	return value;
}
