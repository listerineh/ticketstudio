import { afterEach, describe, expect, it, vi } from 'vitest';
import { HostedCheckout, type Order } from '#lib/api/schemas.js';
import { allowSource } from './notifier-url.js';
import {
	LINK_EVERY_MS,
	LINK_WAIT_MS,
	followable,
	parseOrigin,
	paysThere,
	returnUrl,
	waitForLink
} from './payment-link.js';

const ORIGIN = 'http://localhost:8090';
const LINK = `${ORIGIN}/pay/cs_secret`;
const order = (over: Partial<Order> = {}) =>
	({ orderId: 'o-1', status: 'awaiting_payment', payment: null, ...over }) as Order;
const withLink = (url = LINK) => order({ payment: { url, expiresAt: '2027-01-01T12:10:00Z' } });

afterEach(() => vi.restoreAllMocks());

describe('the setting', () => {
	it('is an origin, nothing more', () => {
		expect(parseOrigin('PAYMENTS_ORIGIN', 'https://checkout.example')).toBe(
			'https://checkout.example'
		);
		expect(parseOrigin('PAYMENTS_ORIGIN', 'http://localhost:8090/')).toBe(ORIGIN);
	});
	it.each(['checkout.example', 'https://checkout.example/pay', 'javascript:alert(1)', '*'])(
		'refuses %s when the app starts',
		(value) => expect(() => parseOrigin('PAYMENTS_ORIGIN', value)).toThrow('PAYMENTS_ORIGIN')
	);
});

describe('a payment link', () => {
	it('is followed on the provider’s own origin', () => {
		expect(followable(withLink(), ORIGIN)).toBe(LINK);
		expect(followable(order(), ORIGIN)).toBeNull();
	});

	it.each([
		'https://evil.example/pay/cs_secret',
		'http://localhost:8090.evil.example/pay/cs_secret',
		'http://localhost:8090@evil.example/pay/cs_secret',
		'https://localhost:8090/pay/cs_secret',
		'not a link cs_secret'
	])('is not followed to %s, and the log never carries it', (url) => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(followable(withLink(url), ORIGIN)).toBeNull();
		expect(log).toHaveBeenCalledOnce();
		expect(String(log.mock.calls[0])).not.toContain('cs_secret');
	});
});

describe('the way back', () => {
	it.each(['/orders', '/es/orders'])('from %s keeps the contract', (path) => {
		const back = returnUrl('http://localhost:4173', path);
		expect(back).toBe(`http://localhost:4173${path}/{orderId}`);
		expect(HostedCheckout.safeParse({ returnUrl: back, locale: 'es' }).success).toBe(true);
	});
});

describe('waiting for the link', () => {
	function clock() {
		let t = 0;
		return { now: () => t, sleep: async (ms: number) => void (t += ms) };
	}
	const ok = (value: Order) => ({ ok: true as const, value });
	const failed = (kind: string) => ({ ok: false as const, error: { kind } }) as never;

	it('asks until it is there', async () => {
		const read = vi
			.fn()
			.mockResolvedValueOnce(ok(order()))
			.mockResolvedValueOnce(failed('unavailable')) // one bad answer is not the end
			.mockResolvedValue(ok(withLink()));
		expect(await waitForLink(order(), read, ORIGIN, clock())).toBe(LINK);
		expect(read).toHaveBeenCalledTimes(3);
	});

	it('does not ask when the order already has it (the same Pay twice)', async () => {
		const read = vi.fn();
		expect(await waitForLink(withLink(), read, ORIGIN, clock())).toBe(LINK);
		expect(read).not.toHaveBeenCalled();
	});

	it('gives up after 3 seconds: the order’s page takes over', async () => {
		const time = clock();
		const read = vi.fn().mockResolvedValue(ok(order()));
		expect(await waitForLink(order(), read, ORIGIN, time)).toBeNull();
		expect(time.now()).toBe(LINK_WAIT_MS);
		expect(read).toHaveBeenCalledTimes(LINK_WAIT_MS / LINK_EVERY_MS);
	});

	it('stops when the order has an outcome, or the session ended', async () => {
		const read = vi.fn().mockResolvedValue(ok(order({ status: 'expired' })));
		expect(await waitForLink(order(), read, ORIGIN, clock())).toBeNull();
		expect(await waitForLink(order({ status: 'paid' }), read, ORIGIN, clock())).toBeNull();
		expect(read).toHaveBeenCalledOnce();
		const out = vi.fn().mockResolvedValue(failed('unauthorized'));
		expect(await waitForLink(order(), out, ORIGIN, clock())).toBeNull();
		expect(out).toHaveBeenCalledOnce();
	});
});

describe('form-action (decision 9)', () => {
	it('gains the provider on checkout only', () => {
		expect(paysThere('/checkout/[holdId]')).toBe(true);
		for (const id of ['/', '/orders/[id]', '/orders', '/events/[slug]', '/auth/login', null])
			expect(paysThere(id)).toBe(false);
		expect(allowSource("form-action 'self'; img-src 'self'", 'form-action', ORIGIN)).toBe(
			`form-action 'self' ${ORIGIN}; img-src 'self'`
		);
	});
});
