import { dev } from '$app/env';
import { GATEWAY_URL } from '$app/env/private';
import { createGateway } from './gateway.js';

/** A gateway client for one request: pass SvelteKit's `event.fetch`. */
export const gatewayFor = (fetch: typeof globalThis.fetch) =>
	createGateway({ baseUrl: GATEWAY_URL, fetch, strict: dev });
