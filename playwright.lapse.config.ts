import { defineConfig } from '@playwright/test';

// What runs out, without waiting for it: the mock gateway with holds that last 6 seconds (a hold
// that lapses at checkout) and access tokens that last 4 (a session renewed from its refresh
// token), on its own ports so it can run beside the main suite's server. Mock only: ticketmesh's
// holds last 10 minutes and its tokens 15.

// So the tests use the mock's accounts even when the main suite runs with E2E_GATEWAY=real
// (`npm run test:e2e` runs both): this config always serves the mock, whose seeds differ.
// The config is loaded again in every worker, so this reaches the tests too.
delete process.env.E2E_GATEWAY;

export default defineConfig({
	webServer: {
		command: 'npm run build && npm run preview -- --port 4177 --strictPort',
		port: 4177,
		env: {
			GATEWAY_URL: 'http://gateway.mock',
			MOCK_GATEWAY: '1',
			MOCK_NOTIFIER_PORT: '4178',
			MOCK_PAYMENTS_PORT: '4181',
			MOCK_HOLD_TTL_SECONDS: '6',
			MOCK_ACCESS_TTL_SECONDS: '4'
		}
	},
	// A lapse failure depends on timing: keep what the browser saw, for the CI report's artifact.
	use: { baseURL: 'http://localhost:4177', trace: 'retain-on-failure' },
	testMatch: '**/*.lapse.{ts,js}'
});
