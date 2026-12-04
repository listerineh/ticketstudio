import { defineConfig } from '@playwright/test';

// A hold that runs out at checkout, without waiting ten minutes: the mock gateway with holds that
// last a few seconds, on its own ports so it can run beside the main suite's server. Mock only:
// ticketmesh's holds last 10 minutes.
export default defineConfig({
	webServer: {
		command: 'npm run build && npm run preview -- --port 4177 --strictPort',
		port: 4177,
		env: {
			GATEWAY_URL: 'http://gateway.mock',
			MOCK_GATEWAY: '1',
			MOCK_NOTIFIER_PORT: '4178',
			MOCK_HOLD_TTL_SECONDS: '6'
		}
	},
	use: { baseURL: 'http://localhost:4177' },
	testMatch: '**/*.lapse.{ts,js}'
});
