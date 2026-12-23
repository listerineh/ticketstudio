import { MOCK_GATEWAY, MOCK_PAYMENTS_PORT, PAYMENTS_ORIGIN } from '$app/env/private';

/** The provider's payment page: the only other origin a buyer is sent to. */
export const paymentsOrigin = MOCK_GATEWAY
	? `http://localhost:${MOCK_PAYMENTS_PORT}`
	: PAYMENTS_ORIGIN;
