// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { Theme } from '#lib/design/theme.js';
import type { Session } from '#lib/server/session.js';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** The visitor's theme, read from the cookie by hooks.server.ts. */
			theme: Theme;
			/** The signed-in visitor, decoded from the session cookie; null when signed out. */
			session: Session | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
