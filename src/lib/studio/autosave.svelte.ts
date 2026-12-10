/**
 * A wizard step that saves itself (T5, d4): after a pause in typing, the step's form is posted
 * to its own action with `autosave=1` at the version the page holds; the answer's version is the
 * next save's. One save at a time: changes made while one is out go in the save after it. A
 * stale version is "changed elsewhere" and stops saving, so nothing of another tab is overwritten.
 * Without JavaScript none of this runs and "Save and continue" is the only save.
 */
import { deserialize } from '$app/forms';

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'conflict' | 'invalid' | 'failed';

/** What a post of the form came back as, reduced to what the saver needs. */
export type SaveAnswer =
	| { kind: 'saved'; version: number }
	| { kind: 'conflict' }
	| { kind: 'invalid' }
	| { kind: 'redirect'; location: string }
	| { kind: 'failed' };

export type Send = (action: string, body: FormData, keepalive: boolean) => Promise<SaveAnswer>;

/** How long typing must pause before a save. */
export const AUTOSAVE_DELAY_MS = 800;

/** Posts to a SvelteKit form action the way `use:enhance` does, and reads its answer. */
export const sendAction: Send = async (action, body, keepalive) => {
	try {
		const response = await fetch(action, {
			method: 'POST',
			body,
			keepalive,
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await response.text());
		if (result.type === 'redirect') return { kind: 'redirect', location: result.location };
		if (result.type === 'success') {
			const version = (result.data as { version?: unknown } | undefined)?.version;
			return typeof version === 'number' ? { kind: 'saved', version } : { kind: 'failed' };
		}
		if (result.type === 'failure' && result.status === 409) return { kind: 'conflict' };
		if (result.type === 'failure' && result.status === 400) return { kind: 'invalid' };
		return { kind: 'failed' };
	} catch {
		return { kind: 'failed' };
	}
};

export class Autosave {
	state: SaveState = $state('idle');
	/** The draft's version as this page last saved or read it. */
	version: number = $state(0);

	#form: HTMLFormElement | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#inFlight: Promise<void> | null = null;
	#again = false;
	readonly #send: Send;
	readonly #navigate: (location: string) => void;
	readonly #read: (form: HTMLFormElement) => FormData;

	constructor(
		version: number,
		{
			send = sendAction,
			navigate = (location: string) => window.location.assign(location),
			read = (form: HTMLFormElement) => new FormData(form)
		}: {
			send?: Send;
			navigate?: (location: string) => void;
			read?: (form: HTMLFormElement) => FormData;
		} = {}
	) {
		this.version = version;
		this.#send = send;
		this.#navigate = navigate;
		this.#read = read;
	}

	/** Whether there are changes not yet saved (waiting for the pause, or for a save to end). */
	get unsaved() {
		return this.#timer !== undefined || this.#again || this.state === 'pending';
	}

	/** An attachment for the step's form: typing or choosing anything in it schedules a save. */
	watch = (form: HTMLFormElement) => {
		this.#form = form;
		const changed = () => this.changed();
		form.addEventListener('input', changed);
		form.addEventListener('change', changed);
		return () => {
			form.removeEventListener('input', changed);
			form.removeEventListener('change', changed);
			clearTimeout(this.#timer);
			this.#timer = undefined;
			if (this.#form === form) this.#form = null;
		};
	};

	/** Something in the form changed (also for edits that fire no event, like the block editor). */
	changed() {
		if (this.state === 'conflict') return;
		this.state = 'pending';
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			void this.#save(false);
		}, AUTOSAVE_DELAY_MS);
	}

	/**
	 * Before "Save and continue": drops the save that waits (the form carries the same fields)
	 * and waits for any save that is out, so the form goes at the version it left.
	 */
	async settle() {
		if (this.#timer !== undefined) {
			clearTimeout(this.#timer);
			this.#timer = undefined;
			if (this.state === 'pending') this.state = 'idle';
		}
		while (this.#inFlight) await this.#inFlight;
		this.#again = false;
	}

	/** Before leaving the step: saves now what is waiting, and waits for any save that is out. */
	async flush(keepalive = false) {
		if (this.#timer !== undefined) {
			clearTimeout(this.#timer);
			this.#timer = undefined;
			await this.#save(keepalive);
		}
		while (this.#inFlight) await this.#inFlight;
	}

	#save(keepalive: boolean): Promise<void> {
		if (this.#inFlight) {
			this.#again = true;
			return this.#inFlight;
		}
		const form = this.#form;
		if (!form || this.state === 'conflict') return Promise.resolve();
		const body = this.#read(form);
		body.set('version', String(this.version));
		body.set('autosave', '1');
		this.state = 'saving';
		this.#inFlight = this.#send(form.action, body, keepalive).then((answer) => {
			this.#inFlight = null;
			this.#settle(answer);
			if (this.#again && this.state !== 'conflict') {
				this.#again = false;
				return this.#save(keepalive);
			}
			this.#again = false;
		});
		return this.#inFlight;
	}

	#settle(answer: SaveAnswer) {
		switch (answer.kind) {
			case 'saved':
				this.version = answer.version;
				this.state = this.#again ? 'pending' : 'saved';
				return;
			case 'redirect':
				// The session ended, or the event was published elsewhere: go where the server says.
				this.state = 'failed';
				this.#navigate(answer.location);
				return;
			default:
				this.state = answer.kind;
		}
	}
}
