import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import es from '../../../messages/es.json';

const keys = (messages: Record<string, string>) =>
	Object.keys(messages)
		.filter((key) => !key.startsWith('$'))
		.sort();

describe('translations', () => {
	it('every message exists in both languages', () => {
		expect(keys(es)).toEqual(keys(en));
	});

	it('no message is empty', () => {
		for (const [key, value] of Object.entries({ ...en, ...es })) {
			if (key.startsWith('$')) continue;
			expect(value.trim(), key).not.toBe('');
		}
	});
});
