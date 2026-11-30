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
	}
});
