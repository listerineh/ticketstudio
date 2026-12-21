<script lang="ts">
	// A venue's form (T3, F3 c5), for a new venue and for an existing one: the details as plain
	// fields, the location as two typed coordinates with a map on demand (F4 b3), the layouts in
	// the block editor, kept in hidden JSON fields the action reads. Without
	// JavaScript the details still post and the layouts go back as they came (the editor needs
	// JavaScript; the page says so). With it, the post stays on the page: a refusal keeps every
	// edit on screen, and a save reloads the venue at its new version.
	import { onMount } from 'svelte';
	import type { Href } from '#lib/href.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Plus, Trash2 } from '@lucide/svelte';
	import type { VenueLayout } from '#lib/api/schemas.js';
	import { BlockEditor } from '#lib/components/block-editor/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { MapPin } from '#lib/components/map-pin/index.js';
	import Field from '#lib/components/field/Field.svelte';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { validateLayout } from '#lib/studio/layout.js';

	/** The details; `lat` and `lng` only when a refused post gives back what was typed. */
	type Details = { name: string; address: string; city: string; lat?: string; lng?: string };
	/** As `#lib/server/venue-form.js` names them. */
	type VenueFormField = 'name' | 'address' | 'city' | 'location' | 'layouts';
	/** The page's `form`: what the action answered, in any of its shapes. */
	type Result =
		| {
				failure?: 'invalid' | 'conflict' | 'unavailable';
				fields?: VenueFormField[];
				values?: Details;
				saved?: boolean;
		  }
		| null
		| undefined;

	let {
		details,
		layouts: saved,
		coordinates,
		version,
		result,
		submitLabel,
		locale,
		reloadHref
	}: {
		details: Details;
		layouts: VenueLayout[];
		coordinates?: { lat: number; lng: number };
		/** The version the venue was read at; null for a new one. */
		version: number | null;
		/** What the action answered (the page's `form`). */
		result: Result;
		submitLabel: string;
		locale: string;
		/** Where "Reload the venue" goes after a conflict. */
		reloadHref?: string;
	} = $props();

	const uid = $props.id();
	// Writable deriveds: edits live here until a save brings the venue back at its new version.
	let layouts = $derived(saved);
	let name = $derived(details.name);
	let address = $derived(details.address);
	let city = $derived(details.city);
	let current = $state(0);
	const layout = $derived(layouts[Math.min(current, layouts.length - 1)]);
	let busy = $state(false);
	let js = $state(false);
	onMount(() => (js = true));

	const fields = $derived(
		new Set(
			result && 'failure' in result && result.failure === 'invalid' ? (result.fields ?? []) : []
		)
	);
	const fieldError = (field: VenueFormField, max: number) =>
		fields.has(field) ? m.venue_invalid_field({ max }) : undefined;
	const layoutIssues = $derived(layouts.some((l) => validateLayout(l).length > 0));

	function addLayout() {
		const taken = new Set(layouts.map((l) => l.id));
		let n = layouts.length + 1;
		while (taken.has(`layout-${n}`)) n++;
		const first = layouts[0]?.blocks ?? [];
		layouts = [
			...layouts,
			{ id: `layout-${n}`, name: m.venue_layout_new({ n }), blocks: structuredClone(first) }
		];
		current = layouts.length - 1;
	}

	function removeLayout() {
		layouts = layouts.filter((_, i) => i !== current);
		current = Math.max(0, current - 1);
	}

	const setLayout = (next: VenueLayout) =>
		(layouts = layouts.map((l, i) => (i === current ? next : l)));
</script>

<form
	method="POST"
	class="flex flex-col gap-10"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	}}
>
	<section aria-labelledby="{uid}-details" class="flex max-w-xl flex-col gap-5">
		<h2 id="{uid}-details" class="font-display text-2xl uppercase">{m.venue_details()}</h2>
		<Field label={m.venue_name()} error={fieldError('name', 200)} required>
			{#snippet children(control)}
				<TextInput {control} name="name" bind:value={name} maxlength={200} autocomplete="off" />
			{/snippet}
		</Field>
		<Field label={m.venue_address()} error={fieldError('address', 200)} required>
			{#snippet children(control)}
				<TextInput
					{control}
					name="address"
					bind:value={address}
					maxlength={200}
					autocomplete="street-address"
				/>
			{/snippet}
		</Field>
		<Field label={m.venue_city()} error={fieldError('city', 100)} required>
			{#snippet children(control)}
				<TextInput
					{control}
					name="city"
					bind:value={city}
					maxlength={100}
					autocomplete="address-level2"
				/>
			{/snippet}
		</Field>
	</section>

	<MapPin
		lat={details.lat ?? (coordinates ? String(coordinates.lat) : '')}
		lng={details.lng ?? (coordinates ? String(coordinates.lng) : '')}
		error={fields.has('location') ? m.map_pin_invalid() : undefined}
	/>

	<section aria-labelledby="{uid}-layouts" class="flex flex-col gap-5">
		<div class="flex flex-col gap-1">
			<h2 id="{uid}-layouts" class="font-display text-2xl uppercase">{m.venue_layouts()}</h2>
			<p class="text-muted">{m.venue_layouts_hint()}</p>
		</div>
		{#if !js}
			<p class="max-w-[60ch] border-l-4 border-line-strong pl-3">{m.venue_needs_js()}</p>
		{/if}
		<div class="flex flex-wrap items-center gap-2" role="group" aria-label={m.venue_layouts()}>
			{#each layouts as l, i (l.id)}
				<button
					type="button"
					aria-pressed={i === current}
					class="min-h-12 border-[length:var(--border-width)] px-4 font-semibold
						{i === current ? 'border-text bg-text text-ground' : 'border-line hover:border-text'}"
					onclick={() => (current = i)}>{l.name || '—'}</button
				>
			{/each}
			{#if layouts.length < 10}
				<Button type="button" variant="ghost" icon={Plus} onclick={addLayout}
					>{m.venue_layout_add()}</Button
				>
			{/if}
		</div>
		{#if layout}
			<div class="flex max-w-xl flex-wrap items-end gap-3">
				<div class="min-w-0 flex-1">
					<Field label={m.venue_layout_name()}>
						{#snippet children(control)}
							<TextInput
								{control}
								value={layout.name}
								maxlength={80}
								autocomplete="off"
								oninput={(e) => setLayout({ ...layout, name: e.currentTarget.value })}
							/>
						{/snippet}
					</Field>
				</div>
				{#if layouts.length > 1}
					<Button type="button" variant="outline" icon={Trash2} onclick={removeLayout}
						>{m.venue_layout_remove()}</Button
					>
				{/if}
			</div>
			{#key layout.id}
				<BlockEditor bind:layout={() => layout, setLayout} {locale} />
			{/key}
		{/if}
	</section>

	<input type="hidden" name="layouts" value={JSON.stringify(layouts)} />
	{#if version !== null}<input type="hidden" name="version" value={version} />{/if}

	<div class="flex flex-col gap-3" aria-live="polite">
		{#if result?.failure}
			<div role="alert" class="flex max-w-[60ch] flex-col gap-3 border-l-4 border-danger pl-3">
				<p class="font-semibold">
					{result.failure === 'conflict'
						? m.venue_conflict()
						: result.failure === 'invalid'
							? m.venue_invalid()
							: m.venue_unavailable()}
				</p>
				{#if result.failure === 'conflict' && reloadHref}
					<a
						href={resolve(reloadHref as Href)}
						data-sveltekit-reload
						class="font-semibold underline underline-offset-4">{m.venue_reload()}</a
					>
				{/if}
			</div>
		{:else if result?.saved}
			<p class="font-semibold">{m.venue_saved()}</p>
		{/if}
		{#if layoutIssues}<p class="text-sm font-semibold text-danger">{m.venue_invalid()}</p>{/if}
		<div><Button type="submit" loading={busy}>{submitLabel}</Button></div>
	</div>
</form>
