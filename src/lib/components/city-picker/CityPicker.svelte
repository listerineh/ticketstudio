<script lang="ts">
	import type { City } from '#lib/api/schemas.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		cities,
		current,
		returnTo,
		all = true,
		distance
	}: {
		/** The cities to offer, most events first (C13), or nearest first with `distance`. */
		cities: (City & { distanceMetres?: number })[];
		/** The city key listed now, or null for every city, undefined when none is (near me). */
		current: string | null | undefined;
		/** The list to land back on: a path on this site. */
		returnTo: string;
		/** Offer every city too. */
		all?: boolean;
		/** How far each city's centre is, already worded ("1,160 km"), when offered by distance. */
		distance?: (metres: number) => string;
	} = $props();

	const far = (city: { distanceMetres?: number }) =>
		distance && city.distanceMetres !== undefined ? distance(city.distanceMetres) : undefined;
</script>

<!--
	The city picker (D2): a plain form posting to /city, so it works without JavaScript. Each
	city is a button; the one listed now is pressed. The server keeps the choice in a cookie and
	lands the buyer on the list with the city in its URL.
-->
<form method="POST" action="/city" aria-label={m.city_picker_label()}>
	<input type="hidden" name="return" value={returnTo} />
	<ul class="flex flex-wrap gap-2">
		{#if all}
			<li>
				<button
					type="submit"
					name="city"
					value="all"
					aria-pressed={current === null}
					class="flex min-h-11 items-center gap-2 border-[length:var(--border-width)] border-line-strong px-3.5 font-semibold text-text transition-colors duration-[var(--duration-fast)] hover:bg-ground-raised aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-ground"
					>{m.city_all()}</button
				>
			</li>
		{/if}
		{#each cities as city (city.key)}
			<li>
				<button
					type="submit"
					name="city"
					value={city.key}
					aria-pressed={current === city.key}
					aria-label={far(city)
						? m.city_option_far({
								city: city.name,
								distance: far(city) ?? '',
								count: city.events
							})
						: m.city_option_label({ city: city.name, count: city.events })}
					class="flex min-h-11 items-center gap-2 border-[length:var(--border-width)] border-line-strong px-3.5 font-semibold text-text transition-colors duration-[var(--duration-fast)] hover:bg-ground-raised aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-ground"
				>
					{city.name}
					{#if far(city)}
						<span aria-hidden="true" class="font-normal tabular-nums">· {far(city)}</span>
					{/if}
					<span aria-hidden="true" class="tabular-nums opacity-70">{city.events}</span>
				</button>
			</li>
		{/each}
	</ul>
</form>
