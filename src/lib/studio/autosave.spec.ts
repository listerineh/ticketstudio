import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/forms', () => ({ deserialize: vi.fn() }));
const { AUTOSAVE_DELAY_MS, Autosave } = await import('./autosave.svelte.js');
type SaveAnswer = import('./autosave.svelte.js').SaveAnswer;

/** A stand-in form: listeners kept by name, and the fields the saver reads. */
function fakeForm(fields: Record<string, string>) {
	const listeners = new Map<string, () => void>();
	const form = {
		action: 'http://studio.test/studio/events/e1/edit/details?/details',
		addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
		removeEventListener: (type: string) => listeners.delete(type)
	} as unknown as HTMLFormElement;
	const type = (name: string, value: string) => {
		fields[name] = value;
		listeners.get('input')?.();
	};
	const read = () => {
		const body = new FormData();
		for (const [k, v] of Object.entries(fields)) body.set(k, v);
		return body;
	};
	return { form, type, read };
}

/** A server that answers each post when told to, and keeps what it was sent. */
function server() {
	const posts: FormData[] = [];
	const pending: Array<(a: SaveAnswer) => void> = [];
	const send = vi.fn(
		(_action: string, body: FormData) =>
			new Promise<SaveAnswer>((resolve) => {
				posts.push(body);
				pending.push(resolve);
			})
	);
	const answer = async (a: SaveAnswer) => {
		pending.shift()?.(a);
		await vi.advanceTimersByTimeAsync(0);
	};
	return { posts, send, answer };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a step that saves itself (d4)', () => {
	it('saves once after a pause in typing, at the version held, then holds the new one', async () => {
		const { form, type, read } = fakeForm({ name: '' });
		const s = server();
		const saver = new Autosave(3, { send: s.send, read });
		saver.watch(form);
		type('name', 'N');
		type('name', 'No');
		type('name', 'Noche');
		expect(saver.state).toBe('pending');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS - 1);
		expect(s.send).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(s.send).toHaveBeenCalledOnce();
		expect(Object.fromEntries(s.posts[0])).toEqual({
			name: 'Noche',
			version: '3',
			autosave: '1'
		});
		expect(saver.state).toBe('saving');
		await s.answer({ kind: 'saved', version: 4 });
		expect(saver).toMatchObject({ state: 'saved', version: 4 });
	});

	it('one save at a time: what changes meanwhile goes next, with the version it got', async () => {
		const { form, type, read } = fakeForm({ name: '' });
		const s = server();
		const saver = new Autosave(1, { send: s.send, read });
		saver.watch(form);
		type('name', 'A');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
		type('name', 'AB');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
		expect(s.send).toHaveBeenCalledOnce();
		await s.answer({ kind: 'saved', version: 2 });
		expect(s.send).toHaveBeenCalledTimes(2);
		expect(Object.fromEntries(s.posts[1])).toMatchObject({ name: 'AB', version: '2' });
		await s.answer({ kind: 'saved', version: 3 });
		expect(saver).toMatchObject({ state: 'saved', version: 3, unsaved: false });
	});

	it('"changed elsewhere" stops saving; a half-typed field is not saved yet and does not stop it', async () => {
		const { form, type, read } = fakeForm({ date: '' });
		const s = server();
		const saver = new Autosave(1, { send: s.send, read });
		saver.watch(form);
		type('date', '2027-0');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
		await s.answer({ kind: 'invalid' });
		expect(saver.state).toBe('invalid');
		type('date', '2027-06-12');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
		await s.answer({ kind: 'conflict' });
		expect(saver).toMatchObject({ state: 'conflict', version: 1 });
		type('date', '2027-06-13');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
		expect(s.send).toHaveBeenCalledTimes(2);
		expect(saver.state).toBe('conflict');
	});

	it('flush saves what waits at once and resolves when nothing is out', async () => {
		const { form, type, read } = fakeForm({ name: '' });
		const s = server();
		const saver = new Autosave(5, { send: s.send, read });
		saver.watch(form);
		type('name', 'Now');
		const flushed = saver.flush();
		expect(s.send).toHaveBeenCalledOnce();
		let done = false;
		void flushed.then(() => (done = true));
		await vi.advanceTimersByTimeAsync(0);
		expect(done).toBe(false);
		await s.answer({ kind: 'saved', version: 6 });
		expect(done).toBe(true);
		expect(saver.version).toBe(6);
	});

	it('settle drops the save that waits (the form carries it) and waits for the one out', async () => {
		const { form, type, read } = fakeForm({ name: '' });
		const s = server();
		const saver = new Autosave(1, { send: s.send, read });
		saver.watch(form);
		type('name', 'A');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
		type('name', 'AB');
		let settled = false;
		void saver.settle().then(() => (settled = true));
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 2);
		expect(settled).toBe(false);
		await s.answer({ kind: 'saved', version: 2 });
		expect(settled).toBe(true);
		expect(s.send).toHaveBeenCalledOnce();
		expect(saver).toMatchObject({ version: 2, unsaved: false });
	});

	it('a redirect (session over, or no longer a draft) goes where the server says', async () => {
		const { form, type, read } = fakeForm({ name: '' });
		const s = server();
		const navigate = vi.fn();
		const saver = new Autosave(1, { send: s.send, read, navigate });
		saver.watch(form);
		type('name', 'x');
		await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
		await s.answer({ kind: 'redirect', location: '/studio' });
		expect(navigate).toHaveBeenCalledWith('/studio');
	});
});
