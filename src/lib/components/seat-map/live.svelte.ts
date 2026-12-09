/**
 * Live seat and zone states for one event, shared by the room plan and the open section
 * through context. Availability arrives after the page shows (the page may come from the edge
 * cache). Then the event's channel (C3) brings each change as it happens; while there is no
 * channel, or it is down, C2 is read every 5 s while the page is visible (follow-availability).
 */
import { createContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { Availability, AvailabilityDelta, SeatState } from '#lib/api/schemas.js';
import { browserSocket } from '#lib/orders/follow.js';
import { followAvailability } from './follow-availability.js';
import { changedSeats, documentVisibility, poll } from './poll.js';
import type { SeatStates } from './seat-model.js';

export class LiveAvailability {
	/** Each read or change writes only the seats that changed: a 2,000-seat map repaints a few. */
	readonly seats = new SvelteMap<string, SeatState>();
	zones = $state<Availability['zones'] | null>(null);
	loaded = $state(false);
	failed = $state(false);
	/** Counts the updates shown; readers that react to a change depend on it. */
	changes = $state(0);
	/** C2's checksum of the state shown; -1 once a change was applied on top of it. */
	#version = -1;
	/** The last change the state shown includes; null when unknown. */
	#seq: number | null = null;
	readonly #url: () => string;

	/** `url` is the availability endpoint, read on every refresh. */
	constructor(url: () => string) {
		this.#url = url;
	}

	/** Seat states once they arrived; null before, so nothing is guessed from the cache. */
	get states(): SeatStates | null {
		return this.loaded ? this.seats : null;
	}

	/**
	 * Reads C2 and shows it; resolves to the `seq` it includes, or null when the read failed or
	 * carried none. A read that answers older than what is shown (a change came meanwhile)
	 * changes nothing.
	 */
	async refresh(): Promise<number | null> {
		try {
			const res = await fetch(this.#url());
			if (!res.ok) throw new Error(String(res.status));
			const next: Availability = await res.json();
			this.failed = false;
			const seq = next.seq ?? null;
			if (seq !== null && this.#seq !== null && seq < this.#seq) return this.#seq;
			this.#seq = seq;
			if (next.version === this.#version) return seq;
			for (const [id, state] of changedSeats(this.seats, next.seats)) this.seats.set(id, state);
			this.zones = next.zones;
			this.loaded = true;
			this.#version = next.version;
			this.changes++;
			return seq;
		} catch {
			// The plan and map keep their last known states; the page says they may be out of date.
			this.failed = true;
			return null;
		}
	}

	/** Shows one change from the channel; one the state already includes is skipped. */
	apply(delta: AvailabilityDelta): void {
		if (this.#seq !== null && delta.seq <= this.#seq) return;
		this.#seq = delta.seq;
		for (const [id, state] of Object.entries(delta.seats)) this.seats.set(id, state);
		if (Object.keys(delta.zones).length) this.zones = { ...this.zones, ...delta.zones };
		this.#version = -1;
		this.changes++;
	}

	/**
	 * Follows the event: its channel at `channel` when there is one, else C2 every 5 s while
	 * the page is visible. Returns the stop function.
	 */
	start(eventId: string, channel: string | null): () => void {
		return followAvailability({
			eventId,
			url: channel,
			open: browserSocket,
			read: () => this.refresh(),
			apply: (delta) => this.apply(delta),
			poll: (task) => poll(task, { intervalMs: 5000, visibility: documentVisibility() })
		});
	}
}

export const [getLive, setLive] = createContext<LiveAvailability>();
