/** A message that comes and goes without taking focus. Errors stay until dismissed. */
export type ToastTone = 'info' | 'success' | 'error';
export type Toast = { id: number; tone: ToastTone; title: string; description?: string };

const AUTO_DISMISS_MS = 6000;

export class Toaster {
	items = $state<Toast[]>([]);
	#next = 1;
	// Bookkeeping, not UI state: nothing renders the timers, so they need no reactivity.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#timers = new Map<number, ReturnType<typeof setTimeout>>();

	show(toast: Omit<Toast, 'id'>, duration = AUTO_DISMISS_MS): number {
		const id = this.#next++;
		this.items = [...this.items, { ...toast, id }];
		// An error is something to act on: it waits for the reader instead of vanishing.
		if (toast.tone !== 'error')
			this.#timers.set(
				id,
				setTimeout(() => this.dismiss(id), duration)
			);
		return id;
	}

	dismiss(id: number): void {
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
		this.items = this.items.filter((t) => t.id !== id);
	}
}

/** The app's one toaster; the Toaster region renders it. */
export const toaster = new Toaster();
