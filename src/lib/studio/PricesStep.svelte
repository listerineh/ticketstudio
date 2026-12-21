<script lang="ts">
	// The prices step (T5, F3 d3b): a price per block of the event's layout, in dollars. A blank
	// one stays missing until the business comes back (the draft keeps it); publishing asks for
	// all. A plain form: it works the same without JavaScript.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { EventDraft } from '#lib/api/schemas.js';
	import { Button } from '#lib/components/button/index.js';
	import Field from '#lib/components/field/Field.svelte';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import type { Autosave } from './autosave.svelte.js';
	import { dollarsOf, priceItems } from './draft-layout.js';

	let {
		draft,
		submit,
		busy,
		saver,
		issues = [],
		values
	}: {
		draft: EventDraft;
		submit: SubmitFunction;
		busy: boolean;
		/** Saves the prices after a pause in typing (d4). */
		saver: Autosave;
		/** Blocks whose typed price was refused. */
		issues?: string[];
		/** What was typed, when a save was refused. */
		values?: Record<string, string>;
	} = $props();

	const items = $derived(priceItems(draft.seatMap));
</script>

{#if items.length === 0}
	<div class="flex max-w-[60ch] flex-col gap-4">
		<p class="text-lg">{m.wizard_prices_no_layout()}</p>
		<div>
			<Button href={resolve(localizeHref(`/studio/events/${draft.id}/edit/layout`) as Href)}
				>{m.wizard_prices_to_layout()}</Button
			>
		</div>
	</div>
{:else}
	<form
		method="POST"
		action="?/prices"
		class="flex flex-col gap-8"
		use:enhance={submit}
		{@attach saver.watch}
	>
		<p class="max-w-[60ch] text-muted">{m.wizard_prices_intro()}</p>
		<div class="flex max-w-xl flex-col gap-5">
			{#each items as item (item.id)}
				<Field
					label={item.name}
					hint={m.wizard_prices_places({ n: item.places })}
					error={issues.includes(item.id) ? m.wizard_prices_issue() : undefined}
				>
					{#snippet children(control)}
						<div class="flex items-center gap-2">
							<span aria-hidden="true" class="font-semibold">$</span>
							<div class="w-40">
								<TextInput
									{control}
									name="price.{item.id}"
									value={values?.[item.id] ?? dollarsOf(item.priceCents)}
									inputmode="decimal"
									autocomplete="off"
								/>
							</div>
							<span class="text-sm text-muted">USD</span>
						</div>
					{/snippet}
				</Field>
			{/each}
		</div>
		<input type="hidden" name="version" value={saver.version} />
		<div><Button type="submit" loading={busy}>{m.wizard_save_continue()}</Button></div>
	</form>
{/if}
