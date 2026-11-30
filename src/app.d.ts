// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { Theme } from '#lib/design/theme.js';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** The visitor's theme, read from the cookie by hooks.server.ts. */
			theme: Theme;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
