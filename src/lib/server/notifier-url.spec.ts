import { describe, expect, it } from 'vitest';
import {
	allowConnect,
	allowSource,
	notifierOrigin,
	notifierSocketUrl,
	showsMap
} from './notifier-url.js';

describe('notifierOrigin', () => {
	it('is the gateway with the WebSocket scheme', () => {
		expect(notifierOrigin('http://localhost:8080', null)).toBe('ws://localhost:8080');
		expect(notifierOrigin('https://api.ticketmesh.example/', null)).toBe(
			'wss://api.ticketmesh.example'
		);
	});

	it('is the mock socket on the page’s host when the gateway is mocked', () => {
		expect(notifierOrigin('http://gateway.mock', { host: 'localhost', port: 4176 })).toBe(
			'ws://localhost:4176'
		);
	});
});

describe('notifierSocketUrl', () => {
	it('carries the ticket, encoded', () => {
		expect(notifierSocketUrl('ws://localhost:8080', 'a+b/c=')).toBe(
			'ws://localhost:8080/v1/notifications/ws?ticket=a%2Bb%2Fc%3D'
		);
	});
});

describe('allowConnect', () => {
	const policy = "default-src 'self'; connect-src 'self'; object-src 'none'";

	it('adds the origin to connect-src only', () => {
		expect(allowConnect(policy, 'ws://localhost:8080')).toBe(
			"default-src 'self'; connect-src 'self' ws://localhost:8080; object-src 'none'"
		);
	});

	it('adds it once', () => {
		const once = allowConnect(policy, 'ws://localhost:8080');
		expect(allowConnect(once, 'ws://localhost:8080')).toBe(once);
	});

	it('leaves a policy without connect-src alone', () => {
		expect(allowConnect("default-src 'self'", 'ws://x')).toBe("default-src 'self'");
	});
});

describe('allowSource and showsMap (F4 b3)', () => {
	const policy = "default-src 'self'; img-src 'self' data:; connect-src 'self'";

	it('adds the tile origin to img-src only, once', () => {
		const once = allowSource(policy, 'img-src', 'https://tile.openstreetmap.org');
		expect(once).toBe(
			"default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'"
		);
		expect(allowSource(once, 'img-src', 'https://tile.openstreetmap.org')).toBe(once);
	});

	it('is only the venue pages, new and saved', () => {
		expect(showsMap('/studio/venues/new')).toBe(true);
		expect(showsMap('/studio/venues/[id]')).toBe(true);
		for (const id of ['/studio/venues', '/', '/events/[slug]', '/studio/events/[id]', null])
			expect(showsMap(id)).toBe(false);
	});
});
