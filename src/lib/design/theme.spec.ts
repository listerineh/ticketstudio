import { describe, expect, it } from 'vitest';
import { parseTheme, returnPath, themeAttribute, themeCookie } from './theme.js';

describe('theme', () => {
	it('parses only the two stored values; the rest follows the system', () => {
		expect(parseTheme('dark')).toBe('dark');
		expect(parseTheme('light')).toBe('light');
		for (const v of ['system', 'neon', '', null, undefined]) expect(parseTheme(v)).toBe('system');
	});

	it('writes no attribute for the system theme', () => {
		expect(themeAttribute('system')).toBe('');
		expect(themeAttribute('dark')).toBe('dark');
	});

	it('stores a choice for a year and expires the cookie for the system theme', () => {
		expect(themeCookie('dark')).toBe('theme=dark; Path=/; Max-Age=31536000; SameSite=Lax');
		expect(themeCookie('system')).toBe('theme=; Path=/; Max-Age=0; SameSite=Lax');
	});
});

describe('returnPath', () => {
	it('keeps a path on this site, with its query', () => {
		expect(returnPath('/es/studio?x=1')).toBe('/es/studio?x=1');
	});

	it.each([
		'//evil.example',
		'/\\evil.example',
		'https://evil.example',
		'javascript:alert(1)',
		'',
		null
	])('sends %s home instead', (value) => expect(returnPath(value)).toBe('/'));
});
