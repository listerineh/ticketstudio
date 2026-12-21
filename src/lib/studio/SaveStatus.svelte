<script lang="ts">
	// Where a step's autosave stands (d4), in words and an icon's shape, never by colour alone.
	// The region is always there, so screen readers hear each change politely; nothing shows
	// until the first change, and nothing at all without JavaScript.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import type { SaveState } from './autosave.svelte.js';

	let { state, reloadHref }: { state: SaveState; reloadHref: string } = $props();

	const text = $derived(
		{
			idle: '',
			pending: m.wizard_autosave_pending(),
			saving: m.wizard_autosave_saving(),
			saved: m.wizard_autosave_saved(),
			conflict: m.wizard_conflict(),
			invalid: m.wizard_autosave_invalid(),
			failed: m.wizard_autosave_failed()
		}[state]
	);
</script>

<div role="status" class="min-h-6 text-sm" data-save-state={state}>
	{#if state === 'conflict'}
		<div class="flex max-w-[60ch] flex-col gap-3 border-l-4 border-danger pl-3">
			<p class="font-semibold">{text}</p>
			<a
				href={resolve(reloadHref as Href)}
				data-sveltekit-reload
				class="font-semibold underline underline-offset-4">{m.wizard_reload()}</a
			>
		</div>
	{:else if text}
		<p class="flex items-center gap-2 text-muted">
			<span aria-hidden="true" class="font-bold">
				{state === 'saved' ? '✓' : state === 'invalid' || state === 'failed' ? '!' : '…'}
			</span>{text}
		</p>
	{/if}
</div>
