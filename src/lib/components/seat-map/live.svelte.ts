/**
 * Live seat and zone states for one event, shared by the room plan and the open section
 * through context. Availability arrives after the page shows (the page may come from the edge
 * cache), then every 5 s while the page is visible, until slice (c) pushes it instead.
 */
import { createContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { Availability, SeatState } from '#lib/api/schemas.js';
import { changedSeats, documentVisibility, poll } from './poll.js';
import type { SeatStates } from './seat-model.js';

export class LiveAvailability {
	/** Each poll writes only the seats that changed: a 2,000-seat map repaints a handful. */
	readonly seats = new SvelteMap<string, SeatState>();
	zones = $state<Availability['zones'] | null>(null);
	loaded = $state(false);
	failed = $state(false);
	/** The availability version shown; readers that react to a change depend on it. */
	version = $state(-1);
	readonly #url: () => string;

	/** `url` is the availability endpoint, read on every refresh. */
	constructor(url: () => string) {
		this.#url = url;
	}

	/** Seat states once they arrived; null before, so nothing is guessed from the cache. */
	get states(): SeatStates | null {
		return this.loaded ? this.seats : null;
	}

	async refresh(): Promise<void> {
		try {
			const res = await fetch(this.#url());
			if (!res.ok) throw new Error(String(res.status));
			const next: Availability = await res.json();
			this.failed = false;
			if (next.version === this.version) return;
			for (const [id, state] of changedSeats(this.seats, next.seats)) this.seats.set(id, state);
			this.zones = next.zones;
			this.loaded = true;
			this.version = next.version;
		} catch {
			// The plan and map keep their last known states; the page says they may be out of date.
			this.failed = true;
		}
	}

	/** Reads now, then every 5 s while the page is visible; returns the stop function. */
	start(): () => void {
		void this.refresh();
		return poll(() => this.refresh(), { intervalMs: 5000, visibility: documentVisibility() });
	}
}

export const [getLive, setLive] = createContext<LiveAvailability>();
