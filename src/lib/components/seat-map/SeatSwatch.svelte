<script lang="ts">
	// One seat's drawing for a state, shared by the map and its legend so they always agree.
	// The state shows by shape as well as tone: an outline, a hatch, a cross, a faint block.
	import type { MapState } from './seat-model.js';

	type SwatchState = MapState | 'selected';

	let {
		x = 0,
		y = 0,
		size,
		state,
		hatch
	}: { x?: number; y?: number; size: number; state: SwatchState; hatch: string } = $props();
</script>

{#if state === 'selected'}
	<!-- Picked: filled in the action ink with a check, so it reads without colour too. -->
	<rect {x} {y} width={size} height={size} class="fill-action stroke-text" stroke-width="1.5" />
	<path
		d="M{x + size * 0.25} {y + size * 0.52}L{x + size * 0.43} {y + size * 0.7}L{x +
			size * 0.76} {y + size * 0.32}"
		class="fill-none stroke-action-text"
		stroke-width="2"
	/>
{:else if state === 'available'}
	<rect {x} {y} width={size} height={size} class="fill-ground stroke-text" stroke-width="1.5" />
{:else if state === 'held'}
	<rect
		{x}
		{y}
		width={size}
		height={size}
		fill="url(#{hatch})"
		class="stroke-muted"
		stroke-width="1"
	/>
{:else if state === 'sold'}
	<rect {x} {y} width={size} height={size} class="fill-line stroke-line" stroke-width="1" />
	<path
		d="M{x + 3} {y + 3}L{x + size - 3} {y + size - 3}M{x + size - 3} {y + 3}L{x + 3} {y + size - 3}"
		class="stroke-muted"
		stroke-width="1.5"
	/>
{:else}
	<rect {x} {y} width={size} height={size} class="fill-line opacity-40" />
{/if}
