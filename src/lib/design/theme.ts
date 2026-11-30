/** The visitor's theme choice. `system` (no cookie) lets the browser follow the OS. */
export type Theme = 'light' | 'dark' | 'system';

export const THEME_COOKIE = 'theme';

/** Reads the cookie value; anything unexpected falls back to following the system. */
export function parseTheme(value: string | undefined): Theme {
	return value === 'light' || value === 'dark' ? value : 'system';
}

/**
 * The value written into <html data-theme="…"> on the server. An empty value matches neither
 * theme selector in tokens.css, so `color-scheme: light dark` follows the OS with no script.
 */
export function themeAttribute(theme: Theme): string {
	return theme === 'system' ? '' : theme;
}
