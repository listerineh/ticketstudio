import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every pair the interface uses, in both themes, held to WCAG 2.2 AA:
// 4.5:1 for text, 3:1 for large display lettering and for non-text marks (focus, rules).
const css = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8');
const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const tokens = new Map(
	[...rootBlock.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
);

type Theme = 'light' | 'dark';

function resolve(value: string, theme: Theme): string {
	const lightDark = value.match(/^light-dark\((.+),\s*(.+)\)$/);
	if (lightDark) return resolve(lightDark[theme === 'light' ? 1 : 2].trim(), theme);
	const ref = value.match(/^var\(--([\w-]+)\)$/);
	if (ref) {
		const next = tokens.get(ref[1]);
		if (!next) throw new Error(`unknown token --${ref[1]}`);
		return resolve(next, theme);
	}
	if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`not a colour: ${value}`);
	return value;
}

function colour(name: string, theme: Theme): string {
	const value = tokens.get(name);
	if (!value) throw new Error(`unknown token --${name}`);
	return resolve(value, theme);
}

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const LARGE = 3;

const pairs: [fg: string, bg: string, min: number][] = [
	['text', 'ground', TEXT],
	['text', 'ground-raised', TEXT],
	['text-muted', 'ground', TEXT],
	['text-muted', 'ground-raised', TEXT],
	['band-text', 'band-hook', TEXT],
	['band-text', 'band-date', TEXT],
	['band-text', 'band-venue', TEXT],
	['band-text', 'band-action', TEXT],
	['action-text', 'action', TEXT],
	['action-text', 'action-hover', TEXT],
	['danger', 'ground', TEXT],
	['success', 'ground', TEXT],
	['display-1', 'ground', LARGE],
	['display-2', 'ground', LARGE],
	['focus', 'ground', LARGE],
	['line-strong', 'ground', LARGE]
];

describe.each(['light', 'dark'] as const)('%s theme', (theme) => {
	it.each(pairs)('--%s on --%s ≥ %s:1', (fg, bg, min) => {
		expect(contrast(colour(fg, theme), colour(bg, theme))).toBeGreaterThanOrEqual(min);
	});
});

describe('the contrast formula', () => {
	it('matches WCAG for black on white', () => {
		expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
	});
});
