<script lang="ts">
	// A seated block as an SVG grid: one cell per seat, rows labelled, aisles and removed seats
	// where the room has them. With `ontoggle`, seats are selectable (click, Space or Enter).
	// Keyboard: one seat is in the tab order (roving tabindex); arrows, Home and End move.
	import { tick } from 'svelte';
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		NAV_KEYS,
		type NavKey,
		ROW_LABEL,
		SEAT,
		type SeatStates,
		type SeatedLayout,
		firstSeat,
		nextSeat,
		stateOf
	} from './seat-model.js';
	import SeatSwatch from './SeatSwatch.svelte';

	let {
		layout,
		states,
		currency,
		locale,
		selected,
		ontoggle
	}: {
		layout: SeatedLayout;
		/** Seat states from availability; null until it arrives. */
		states: SeatStates | null;
		currency: string;
		locale: string;
		/** The buyer's picked seats; with `ontoggle` the map is selectable. */
		selected?: ReadonlySet<string>;
		ontoggle?: (seatId: string) => void;
	} = $props();

	const uid = $props.id();
	const hatch = `${uid}-hatch`;
	let svg: SVGSVGElement | undefined = $state();
	let focused = $state<string | null>(null);
	const current = $derived(focused ?? firstSeat(layout, states));
	const price = $derived(
		layout.priceCents === undefined ? null : money(layout.priceCents, currency, locale)
	);
	const stateText = {
		available: m.map_state_available,
		held: m.map_state_held,
		sold: m.map_state_sold,
		unknown: m.map_state_unknown
	};

	async function onkeydown(event: KeyboardEvent) {
		if (ontoggle && (event.key === ' ' || event.key === 'Enter')) {
			event.preventDefault();
			ontoggle(current);
			return;
		}
		if (!NAV_KEYS.includes(event.key)) return;
		event.preventDefault();
		focused = nextSeat(layout, current, event.key as NavKey);
		await tick();
		svg?.querySelector<SVGElement>(`[data-seat="${focused}"]`)?.focus();
	}
</script>

<div class="overflow-x-auto">
	<svg
		bind:this={svg}
		role="grid"
		tabindex="-1"
		aria-label={m.map_block_label({ block: layout.name })}
		width={layout.width}
		height={layout.height}
		viewBox="0 0 {layout.width} {layout.height}"
		class="block"
		{onkeydown}
	>
		<defs>
			<pattern
				id={hatch}
				width="4"
				height="4"
				patternUnits="userSpaceOnUse"
				patternTransform="rotate(45)"
			>
				<rect width="4" height="4" class="fill-ground" />
				<line x1="0" y1="0" x2="0" y2="4" class="stroke-muted" stroke-width="1.5" />
			</pattern>
		</defs>
		{#each layout.rows as row (row.label)}
			<g role="row" aria-label={m.map_row({ row: row.label })}>
				<text
					x={ROW_LABEL - 8}
					y={row.y + SEAT / 2}
					text-anchor="end"
					dominant-baseline="central"
					class="fill-muted text-[11px] font-semibold"
					aria-hidden="true">{row.label}</text
				>
				{#each row.seats as seat (seat.id)}
					{@const state = stateOf(states, seat.id)}
					{@const picked = selected?.has(seat.id) ?? false}
					<!-- Keys are handled once on the grid (roving tabindex), where this cell's keydown bubbles. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<g
						role="gridcell"
						data-seat={seat.id}
						data-state={state}
						tabindex={seat.id === current ? 0 : -1}
						aria-selected={ontoggle ? picked : undefined}
						aria-label={price === null
							? m.map_seat_unpriced({
									block: layout.name,
									row: seat.row,
									number: seat.number,
									state: picked ? m.map_state_selected() : stateText[state]()
								})
							: m.map_seat({
									block: layout.name,
									row: seat.row,
									number: seat.number,
									price,
									state: picked ? m.map_state_selected() : stateText[state]()
								})}
						class="seat outline-none"
						onfocus={() => (focused = seat.id)}
						onclick={ontoggle
							? () => {
									focused = seat.id;
									ontoggle(seat.id);
								}
							: undefined}
					>
						<SeatSwatch
							x={seat.x}
							y={seat.y}
							size={SEAT}
							state={picked ? 'selected' : state}
							{hatch}
						/>
					</g>
				{/each}
			</g>
		{/each}
	</svg>
</div>

<style>
	/* A seat pops when picked (desktop pass B4): its picked drawing is new, so it grows in from
	   below its size, on the motion tokens (0 under reduced motion). The pick is already made. */
	.seat[aria-selected='true'] :global(rect) {
		transform-box: fill-box;
		transform-origin: center;
		transition: scale var(--duration-fast) var(--ease-out);
		@starting-style {
			scale: 0.6;
		}
	}
	/* The focus ring drawn as part of the seat: SVG groups take no CSS outline. */
	.seat:focus-visible :global(rect) {
		stroke: var(--focus);
		stroke-width: 3;
	}
</style>
