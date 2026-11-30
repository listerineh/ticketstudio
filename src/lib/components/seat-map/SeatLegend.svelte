<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import SeatSwatch from './SeatSwatch.svelte';
	import type { MapState } from './seat-model.js';

	const uid = $props.id();
	const hatch = `${uid}-hatch`;
	const items: { state: MapState | 'selected'; label: () => string }[] = [
		{ state: 'available', label: m.map_state_available },
		{ state: 'selected', label: m.map_state_selected },
		{ state: 'held', label: m.map_state_held },
		{ state: 'sold', label: m.map_state_sold }
	];
</script>

<div>
	<h3 class="sr-only">{m.map_legend()}</h3>
	<ul class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
		{#each items as item (item.state)}
			<li class="flex items-center gap-2">
				<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
					<defs>
						<pattern
							id="{hatch}-{item.state}"
							width="4"
							height="4"
							patternUnits="userSpaceOnUse"
							patternTransform="rotate(45)"
						>
							<rect width="4" height="4" class="fill-ground" />
							<line x1="0" y1="0" x2="0" y2="4" class="stroke-muted" stroke-width="1.5" />
						</pattern>
					</defs>
					<SeatSwatch size={16} state={item.state} hatch="{hatch}-{item.state}" />
				</svg>
				<span class="first-letter:uppercase">{item.label()}</span>
			</li>
		{/each}
	</ul>
</div>
