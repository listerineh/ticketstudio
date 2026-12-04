import { GATEWAY_URL, MOCK_GATEWAY, MOCK_NOTIFIER_PORT } from '$app/env/private';
import { notifierOrigin } from './notifier-url.js';

/** The notifier's WebSocket origin for a request to this app (its host matters for the mock). */
export const notifierOriginFor = (url: URL) =>
	notifierOrigin(
		GATEWAY_URL,
		MOCK_GATEWAY ? { host: url.hostname, port: MOCK_NOTIFIER_PORT } : null
	);
