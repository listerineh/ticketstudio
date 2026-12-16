import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// Inline the stylesheet (30 KB raw, 7 KB gzip today) so it stops blocking the first
			// paint (LCP). The threshold counts raw bytes; tests/first-paint.e2e.ts fails once
			// the CSS outgrows it.
			// 40 KB until the desktop pass (2026-12-16): the shell's menu, sidebar and motion took the
			// CSS past it; raised by the owner to 56 KB (M1).
			inlineStyleThreshold: 56 * 1024,
			// Scripts run only from this site or with this response's nonce: no 'unsafe-inline'.
			// Styles allow inline attributes (Svelte's style: directives and transitions write them).
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		}),

		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			emitTsDeclarations: true,
			// The URL decides the language (/ is English, /es/… Spanish), so every page is
			// linkable and indexable per language; the cookie only remembers a choice.
			strategy: ['url', 'cookie', 'baseLocale']
		})
	],
	// Pre-bundled up front: discovered mid-run, Vite reloads the browser tests (flaky runs).
	optimizeDeps: { include: ['zod', 'leaflet/dist/leaflet-src.esm.js'] },
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
