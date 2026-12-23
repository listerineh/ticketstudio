import { defineEnvVars } from '@sveltejs/kit/env';
import { parseOrigin } from './lib/server/payment-link.js';

// Server-only configuration, read when the app starts ($app/env/private).
export const variables = defineEnvVars({
	GATEWAY_URL: {
		description: 'Base URL of the ticketmesh gateway. `make up` in ticketmesh serves it on :8080.',
		schema: (value) => value || 'http://localhost:8080'
	},
	MOCK_GATEWAY: {
		description:
			'"1" answers gateway calls with the in-process MSW mock (Playwright, demos). Never in production.',
		schema: (value) => value === '1'
	},
	MOCK_NOTIFIER_PORT: {
		description:
			'Port of the mock notifier WebSocket (with MOCK_GATEWAY). Playwright uses its own, so a dev server can keep 4175.',
		schema: (value) => {
			const port = Number(value || 4175);
			if (!Number.isInteger(port) || port < 1 || port > 65535)
				throw new Error(`MOCK_NOTIFIER_PORT must be a port, got ${value}`);
			return port;
		}
	},
	MOCK_PAYMENTS_PORT: {
		description:
			"Port of the mock's sample payment page (with MOCK_GATEWAY, F7 slice a). Playwright uses its own, so a dev server can keep 4179.",
		schema: (value) => {
			const port = Number(value || 4179);
			if (!Number.isInteger(port) || port < 1 || port > 65535)
				throw new Error(`MOCK_PAYMENTS_PORT must be a port, got ${value}`);
			return port;
		}
	},
	PAYMENTS_ORIGIN: {
		description:
			"Origin of the payment provider's page, the only other site a buyer is sent to (F7). ticketmesh's local stand-in serves it on :8090. The mock has its own (MOCK_PAYMENTS_PORT).",
		schema: (value) => parseOrigin('PAYMENTS_ORIGIN', value || 'http://localhost:8090')
	},
	MOCK_HOLD_TTL_SECONDS: {
		description:
			'How long a mock hold lasts (with MOCK_GATEWAY), 600 like ticketmesh. The lapse e2e uses a few seconds.',
		schema: (value) => {
			const seconds = Number(value || 600);
			if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600)
				throw new Error(`MOCK_HOLD_TTL_SECONDS must be 1 to 3600, got ${value}`);
			return seconds;
		}
	},
	MOCK_ACCESS_TTL_SECONDS: {
		description:
			'How long a mock access token lasts (with MOCK_GATEWAY), 900 like ticketmesh. The session e2e uses a few seconds to see it refreshed.',
		schema: (value) => {
			const seconds = Number(value || 900);
			if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600)
				throw new Error(`MOCK_ACCESS_TTL_SECONDS must be 1 to 3600, got ${value}`);
			return seconds;
		}
	},
	ORDERS_PAGE_SIZE: {
		description:
			'Orders per page of My tickets, 1 to 50 (ticketmesh C6), 20 by default. The e2e uses 2, so a second page needs three orders.',
		schema: (value) => {
			const size = Number(value || 20);
			if (!Number.isInteger(size) || size < 1 || size > 50)
				throw new Error(`ORDERS_PAGE_SIZE must be 1 to 50, got ${value}`);
			return size;
		}
	},
	STUDIO_PAGE_SIZE: {
		description:
			"Events per page of the Studio's list, 1 to 100 (ticketmesh C11), 20 by default. The e2e uses 2, so the sample business's four events make a second page.",
		schema: (value) => {
			const size = Number(value || 20);
			if (!Number.isInteger(size) || size < 1 || size > 100)
				throw new Error(`STUDIO_PAGE_SIZE must be 1 to 100, got ${value}`);
			return size;
		}
	}
});
