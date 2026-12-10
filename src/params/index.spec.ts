import { describe, expect, it } from 'vitest';
import { params } from './index.js';

describe('route matchers (SvelteKit 3: Standard Schema)', () => {
	it('a wizard step matches; anything else is an issue', () => {
		expect(params.step['~standard'].validate('limit')).toEqual({ value: 'limit' });
		expect(params.step['~standard'].validate('publish')).toHaveProperty('issues');
		expect(params.step['~standard'].validate('')).toHaveProperty('issues');
	});
});
