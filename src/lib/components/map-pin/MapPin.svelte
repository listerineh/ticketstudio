<script lang="ts">
	// A venue's location (D6, F4 slice b): two typed fields, latitude and longitude, are the
	// source of truth and post with the form, so the pin works without JavaScript. With it, a map
	// (Leaflet, loaded only when opened) drops and drags the pin and fills the fields; the arrow
	// keys move it about 10 m (100 m with Shift) and Enter drops it in the middle, each move said
	// aloud. "Use my location" asks the browser only when pressed. Everything is kept to 5
	// decimals, about 1 m (decision 4).
	import { onMount, tick } from 'svelte';
	import { LocateFixed, Map as MapIcon, Trash2 } from '@lucide/svelte';
	import type { Coordinates } from '#lib/api/schemas.js';
	import { Button } from '#lib/components/button/index.js';
	import Field from '#lib/components/field/Field.svelte';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { OSM_TILES, moved, readPin, rounded } from './geo.js';
	import type { PinMap } from './leaflet-map.js';

	let {
		lat: initialLat = '',
		lng: initialLng = '',
		error,
		tiles = OSM_TILES,
		id = 'location'
	}: {
		/** The fields' first values, as typed or as saved. */
		lat?: string;
		lng?: string;
		/** Why the typed pin was refused; marks the fields. */
		error?: string;
		/** A tile URL template, or null for a map without tiles (tests). */
		tiles?: string | null;
		/** The fieldset's id: the venue list's "No location" links here. */
		id?: string;
	} = $props();

	// Writable deriveds: a saved venue coming back at a new version resets them.
	let lat = $derived(initialLat);
	let lng = $derived(initialLng);
	const typed = $derived(readPin(lat, lng));
	const pin = $derived(typed.ok ? typed.pin : null);

	let js = $state(false);
	let canLocate = $state(false);
	onMount(() => {
		js = true;
		canLocate = 'geolocation' in navigator;
		// Cleanup here rather than onDestroy: no other component uses onDestroy, and importing it
		// moves it into the Svelte runtime chunk every route loads (+0.07 KB on the seat picker).
		return () => map?.destroy();
	});

	let open = $state(false);
	let loading = $state(false);
	let failed = $state(false);
	let said = $state('');
	let element: HTMLDivElement | undefined = $state();
	let map: PinMap | null = null;

	/** Puts the pin (or none) in the fields and on the map, and says so. */
	function put(next: Coordinates | null) {
		lat = next ? String(next.lat) : '';
		lng = next ? String(next.lng) : '';
		map?.setPin(next);
		said = next
			? m.map_pin_at({ lat: String(next.lat), lng: String(next.lng) })
			: m.map_pin_removed();
	}

	// A pin typed in the fields shows on an open map.
	$effect(() => {
		if (typed.ok) map?.setPin(typed.pin);
	});

	async function showMap() {
		failed = false;
		open = true;
		loading = true;
		await tick();
		try {
			const { mountMap } = await import('./leaflet-map.js');
			if (!element || !open) return;
			map = mountMap(element, {
				pin,
				tiles,
				attribution: m.map_pin_attribution(),
				pinLabel: m.map_pin_marker(),
				onPick: (at) => put(rounded(at))
			});
		} catch {
			open = false;
			failed = true;
		} finally {
			loading = false;
		}
	}

	function hideMap() {
		map?.destroy();
		map = null;
		open = false;
	}

	const STEP = 10;
	const ARROWS: Record<string, [north: number, east: number]> = {
		ArrowUp: [1, 0],
		ArrowDown: [-1, 0],
		ArrowRight: [0, 1],
		ArrowLeft: [0, -1]
	};

	function onkeydown(e: KeyboardEvent) {
		if (!map) return;
		if (e.key === 'Enter') {
			e.preventDefault();
			put(rounded(map.center()));
			return;
		}
		const arrow = ARROWS[e.key];
		if (!arrow) return;
		e.preventDefault();
		const metres = e.shiftKey ? STEP * 10 : STEP;
		put(moved(pin ?? rounded(map.center()), arrow[0] * metres, arrow[1] * metres));
	}

	function locate() {
		said = m.map_pin_locating();
		navigator.geolocation.getCurrentPosition(
			(at) => put(rounded({ lat: at.coords.latitude, lng: at.coords.longitude })),
			() => (said = m.map_pin_refused()),
			{ enableHighAccuracy: true, timeout: 15_000 }
		);
	}
</script>

<fieldset {id} class="flex max-w-xl scroll-mt-24 flex-col gap-5">
	<legend class="mb-1 font-display text-2xl uppercase">{m.map_pin_legend()}</legend>
	<p class="-mt-3 text-muted">{m.map_pin_hint()}</p>
	<div class="grid gap-4 sm:grid-cols-2">
		<Field label={m.map_pin_lat()} {error}>
			{#snippet children(control)}
				<TextInput {control} name="lat" bind:value={lat} autocomplete="off" spellcheck={false} />
			{/snippet}
		</Field>
		<Field label={m.map_pin_lng()}>
			{#snippet children(control)}
				<TextInput
					control={{ ...control, invalid: control.invalid || Boolean(error) }}
					name="lng"
					bind:value={lng}
					autocomplete="off"
					spellcheck={false}
				/>
			{/snippet}
		</Field>
	</div>

	{#if js}
		<div class="flex flex-wrap gap-2">
			{#if open}
				<Button type="button" variant="outline" icon={MapIcon} onclick={hideMap}
					>{m.map_pin_hide()}</Button
				>
			{:else}
				<Button type="button" variant="outline" icon={MapIcon} onclick={showMap}
					>{m.map_pin_show()}</Button
				>
			{/if}
			{#if canLocate}
				<Button type="button" variant="ghost" icon={LocateFixed} onclick={locate}
					>{m.map_pin_here()}</Button
				>
			{/if}
			{#if pin}
				<Button type="button" variant="ghost" icon={Trash2} onclick={() => put(null)}
					>{m.map_pin_remove()}</Button
				>
			{/if}
		</div>
	{/if}

	{#if open}
		<p id="{id}-help" class="text-sm text-muted">{m.map_pin_map_help()}</p>
		<!-- The map is one tab stop, a widget of its own: the picker's keys move the pin (Leaflet's are
		off). Svelte does not count role="application" as interactive, so it is told here. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			bind:this={element}
			role="application"
			tabindex="0"
			aria-label={m.map_pin_map()}
			aria-describedby="{id}-help"
			aria-busy={loading || undefined}
			{onkeydown}
			class="pin-map h-72 w-full border-[length:var(--border-width)] border-line-strong bg-ground-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text sm:h-96"
		>
			{#if loading}<p class="p-4 text-sm text-muted">{m.map_pin_loading()}</p>{/if}
		</div>
	{/if}

	<p role="status" class="text-sm font-semibold empty:hidden">
		{failed ? m.map_pin_failed() : said}
	</p>
</fieldset>

<style>
	/* OpenStreetMap's credit, which its licence asks for: Leaflet draws its link in blue without an
	   underline, which axe refuses (link-in-text-block); here it is the theme's text, underlined.
	   Scoped under the map so these win over Leaflet's own rules, whose stylesheet loads later. */
	.pin-map :global(.leaflet-control-attribution) {
		background: var(--ground-raised);
		color: var(--text);
	}
	.pin-map :global(.leaflet-control-attribution a) {
		color: inherit;
		text-decoration: underline;
	}
</style>
