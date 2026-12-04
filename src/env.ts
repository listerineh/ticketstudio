import { defineEnvVars } from '@sveltejs/kit/env';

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
	}
});
