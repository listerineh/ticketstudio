<script lang="ts">
	// The layout step (T4, T5, F3 d3b): a layout from the business's venues, copied into the event
	// (R9), or one built or edited here in the block editor. Copying is a plain form, so it works
	// without JavaScript; the editor needs it, and the page says so.
	import { onMount, untrack } from 'svelte';
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { EventDraft, Venue, VenueLayout } from '#lib/api/schemas.js';
	import { BlockEditor } from '#lib/components/block-editor/index.js';
	import { Button } from '#lib/components/button/index.js';
	import Field from '#lib/components/field/Field.svelte';
	import { RadioCards, type RadioCardOption } from '#lib/components/radio-cards/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import type { Autosave } from './autosave.svelte.js';
	import { capacityOf, validateLayout } from './layout.js';

	type BuildIssue = 'venueName' | 'venueCity' | 'layout';

	let {
		draft,
		venues,
		layout: start,
		locale,
		submit,
		busy,
		saver,
		copyRefused = false,
		buildIssues = [],
		buildValues
	}: {
		draft: EventDraft;
		/** The business's venues; null when they could not be read. */
		venues: Venue[] | null;
		/** What the editor starts from: the event's own layout, or a first section. */
		layout: VenueLayout;
		locale: string;
		submit: SubmitFunction;
		busy: boolean;
		/** Saves the layout built here after a pause (d4); the copy is a choice, never autosaved. */
		saver: Autosave;
		copyRefused?: boolean;
		buildIssues?: BuildIssue[];
		buildValues?: { venueName: string; venueCity: string };
	} = $props();

	const uid = $props.id();
	let js = $state(false);
	onMount(() => (js = true));
	// Edits live here until a save goes on to the prices.
	let layout = $derived(start);
	// The editor's buttons (add, move, remove a block) fire no input event: watch the layout.
	let editorReady = false;
	$effect(() => {
		JSON.stringify(layout);
		if (!editorReady) {
			editorReady = true;
			return;
		}
		untrack(() => saver.changed());
	});
	const layoutIssues = $derived(validateLayout(layout).length > 0);

	const options: RadioCardOption[] = $derived(
		(venues ?? []).flatMap((v) =>
			v.layouts.map((l) => ({
				value: `${v.id}/${l.id}`,
				label: m.wizard_layout_copy_option({ venue: v.name, layout: l.name }),
				description: m.wizard_layout_copy_detail({ city: v.city, places: capacityOf(l) })
			}))
		)
	);
	// svelte-ignore state_referenced_locally
	let picked = $state(draft.venueRef ? `${draft.venueRef.venueId}/${draft.venueRef.layoutId}` : '');
	const editing = $derived(Boolean(draft.seatMap && 'blocks' in draft.seatMap));
	const has = (issue: BuildIssue) => buildIssues.includes(issue);
</script>

<div class="flex flex-col gap-12">
	{#if draft.venue && draft.seatMap}
		<p class="font-semibold">
			{m.wizard_layout_current({
				venue: draft.venue.name,
				city: draft.venue.city,
				places: draft.capacity
			})}
		</p>
	{/if}

	<section aria-labelledby="{uid}-copy" class="flex max-w-2xl flex-col gap-5">
		<div class="flex flex-col gap-1">
			<h3 id="{uid}-copy" class="font-display text-2xl uppercase">
				{m.wizard_layout_copy_title()}
			</h3>
			<p class="text-muted">{m.wizard_layout_copy_hint()}</p>
		</div>
		{#if venues === null}
			<p class="max-w-[60ch] border-l-4 border-line-strong pl-3">
				{m.wizard_layout_venues_unavailable()}
			</p>
		{:else if options.length === 0}
			<p class="max-w-[60ch]">{m.wizard_layout_no_venues()}</p>
			<a
				href={resolve(localizeHref('/studio/venues') as Href)}
				class="font-semibold underline underline-offset-4">{m.wizard_layout_venues_link()}</a
			>
		{:else}
			<!-- novalidate: the server says "choose one" in the page's language. -->
			<form
				method="POST"
				action="?/copy"
				novalidate
				class="flex flex-col gap-5"
				use:enhance={submit}
			>
				<RadioCards
					legend={m.wizard_layout_copy_legend()}
					name="layout"
					{options}
					bind:value={picked}
					required
				/>
				{#if copyRefused}
					<p role="alert" class="font-semibold text-danger">{m.wizard_layout_copy_choose()}</p>
				{/if}
				<input type="hidden" name="version" value={saver.version} />
				<div>
					<Button type="submit" loading={busy}>{m.wizard_layout_copy_submit()}</Button>
				</div>
			</form>
		{/if}
	</section>

	<section aria-labelledby="{uid}-build" class="flex flex-col gap-5">
		<div class="flex max-w-2xl flex-col gap-1">
			<h3 id="{uid}-build" class="font-display text-2xl uppercase">
				{editing ? m.wizard_layout_edit_title() : m.wizard_layout_build_title()}
			</h3>
			<p class="text-muted">{m.wizard_layout_build_hint()}</p>
		</div>
		{#if !js}
			<p class="max-w-[60ch] border-l-4 border-line-strong pl-3">{m.wizard_layout_needs_js()}</p>
		{:else}
			<form
				method="POST"
				action="?/build"
				class="flex flex-col gap-6"
				use:enhance={submit}
				{@attach saver.watch}
			>
				<div class="grid max-w-2xl gap-5 sm:grid-cols-2">
					<Field
						label={m.wizard_layout_venue_name()}
						error={has('venueName') ? m.wizard_layout_issue_venue_name() : undefined}
						required
					>
						{#snippet children(control)}
							<TextInput
								{control}
								name="venueName"
								value={buildValues?.venueName ?? draft.venue?.name ?? ''}
								maxlength={200}
								autocomplete="off"
							/>
						{/snippet}
					</Field>
					<Field
						label={m.wizard_layout_venue_city()}
						error={has('venueCity') ? m.wizard_layout_issue_venue_city() : undefined}
						required
					>
						{#snippet children(control)}
							<TextInput
								{control}
								name="venueCity"
								value={buildValues?.venueCity ?? draft.venue?.city ?? ''}
								maxlength={100}
								autocomplete="address-level2"
							/>
						{/snippet}
					</Field>
				</div>
				<BlockEditor bind:layout {locale} />
				<input type="hidden" name="layout" value={JSON.stringify(layout)} />
				<input type="hidden" name="version" value={saver.version} />
				{#if layoutIssues || has('layout')}
					<p class="text-sm font-semibold text-danger">{m.wizard_layout_issue_layout()}</p>
				{/if}
				<div><Button type="submit" loading={busy}>{m.wizard_layout_save()}</Button></div>
			</form>
		{/if}
	</section>
</div>
