<script lang="ts">
	// A seated block as an SVG grid: one cell per seat, rows labelled, aisles and removed seats
	// where the room has them. Read-only for now (slice a); selection joins in slice b.
	// Keyboard: one seat is in the tab order (roving tabindex); arrows, Home and End move.
	import { tick } from 'svelte';
	import type { SeatState } from '#lib/api/schemas.js';
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		NAV_KEYS,
		type NavKey,
		ROW_LABEL,
		SEAT,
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
		locale
	}: {
		layout: SeatedLayout;
		/** Seat states from availability; null until it arrives. */
		states: Record<string, SeatState> | null;
		currency: string;
		locale: string;
	} = $props();

	const uid = $props.id();
	const hatch = `${uid}-hatch`;
	let svg: SVGSVGElement | undefined = $state();
	let focused = $state<string | null>(null);
	const current = $derived(focused ?? firstSeat(layout, states));
	const price = $derived(money(layout.priceCents, currency, locale));
	const stateText = {
		available: m.map_state_available,
		held: m.map_state_held,
		sold: m.map_state_sold,
		unknown: m.map_state_unknown
	};

	async function onkeydown(event: KeyboardEvent) {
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
					<g
						role="gridcell"
						data-seat={seat.id}
						data-state={state}
						tabindex={seat.id === current ? 0 : -1}
						aria-label={m.map_seat({
							block: layout.name,
							row: seat.row,
							number: seat.number,
							price,
							state: stateText[state]()
						})}
						class="seat outline-none"
						onfocus={() => (focused = seat.id)}
					>
						<SeatSwatch x={seat.x} y={seat.y} size={SEAT} {state} {hatch} />
					</g>
				{/each}
			</g>
		{/each}
	</svg>
</div>

<style>
	/* The focus ring drawn as part of the seat: SVG groups take no CSS outline. */
	.seat:focus-visible :global(rect) {
		stroke: var(--focus);
		stroke-width: 3;
	}
</style>
