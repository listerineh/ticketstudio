import { describe, expect, it } from 'vitest';
import { cityKey } from './city-key.js';

describe('cityKey (C12, slice a decision 2)', () => {
	it.each([
		['Quito', 'quito'],
		['  quito ', 'quito'],
		['QUITO', 'quito'],
		['Bogotá', 'bogota'],
		['São  Paulo', 'sao paulo'],
		['Ciudad de\tMéxico', 'ciudad de mexico'],
		['Zürich', 'zurich']
	])('%j is %j', (city, key) => expect(cityKey(city)).toBe(key));

	it('keeps letters that do not decompose', () => {
		expect(cityKey('Łódź')).toBe('łodz');
	});
});
