import { defineConfig } from '@playwright/test';

// The app runs against the in-process MSW gateway by default, so e2e needs no backend.
// E2E_GATEWAY=real points it at a running ticketmesh (`make up`, gateway on :8080) instead.
const real = process.env.E2E_GATEWAY === 'real';

export default defineConfig({
	webServer: {
		command: 'npm run build && npm run preview',
		port: 4173,
		env: real
			? {
					GATEWAY_URL: process.env.GATEWAY_URL ?? 'http://localhost:8080',
					ORDERS_PAGE_SIZE: '2',
					STUDIO_PAGE_SIZE: '2'
				}
			: {
					GATEWAY_URL: 'http://gateway.mock',
					MOCK_GATEWAY: '1',
					MOCK_NOTIFIER_PORT: '4176',
					MOCK_PAYMENTS_PORT: '4180',
					// My tickets and the Studio page by 2 here, so a few rows make a second page.
					ORDERS_PAGE_SIZE: '2',
					STUDIO_PAGE_SIZE: '2'
				}
	},
	// With E2E_GATEWAY=real, a fresh sample event per run (paid seats stay sold).
	globalSetup: './tests/global-setup.ts',
	projects: [
		// Every behaviour spec, at Playwright's default 1280 × 720.
		{ name: 'default', testMatch: '**/*.e2e.{ts,js}' },
		// The desktop pass (tasks/plan-desktop.md, decision 5): the layout spec at 1440 × 900.
		{
			name: 'desktop',
			testMatch: '**/*.layout.{ts,js}',
			use: { viewport: { width: 1440, height: 900 } }
		}
	]
	// The lapse tests need holds that last seconds: their own server, playwright.lapse.config.ts.
});
