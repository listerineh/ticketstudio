/**
 * Creates a business and its first member on a running ticketmesh, through the admin endpoint
 * (C8), and prints the member's credentials: the way into the Studio on the real stack. Logs
 * in as ticketmesh's dev admin (docker-compose AUTH_DEV_SEED_ADMIN). Against the mock there is
 * nothing to run: `MOCK_GATEWAY=1 npm run dev` seeds organizer@sample.test as the member of a
 * sample business. The e2e suite creates its own business per run (tests/global-setup.ts).
 *
 *   npm run seed:business                      (ticketmesh: make up)
 *   BUSINESS_NAME="Teatro Sur" BUSINESS_EMAIL=me@example.test BUSINESS_PASSWORD=... npm run seed:business
 */
import { createBusinessAccount } from './sample-gateway.ts';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const ADMIN = {
	email: process.env.ADMIN_EMAIL ?? 'admin@ticketmesh.test',
	password: process.env.ADMIN_PASSWORD ?? 'local-admin-password'
};
const name = process.env.BUSINESS_NAME ?? 'Sample productions (sample data)';
const member =
	process.env.BUSINESS_EMAIL && process.env.BUSINESS_PASSWORD
		? { email: process.env.BUSINESS_EMAIL, password: process.env.BUSINESS_PASSWORD }
		: undefined;

const account = await createBusinessAccount(GATEWAY, ADMIN, name, member);
console.log(`business ${account.businessId} ("${name}"); member ${account.email}`);
if (!member) console.log(`password: ${account.password} (test credentials, local stack only)`);
