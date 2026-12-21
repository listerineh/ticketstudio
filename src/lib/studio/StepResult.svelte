<script lang="ts">
	// What a refused step says (T5): the problem in words, and after a conflict a way to the
	// version someone else saved. Announced politely, so a screen reader hears it after a post.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';

	let {
		failure,
		reloadHref
	}: {
		failure:
			| 'invalid'
			| 'limit'
			| 'copy'
			| 'build'
			| 'prices'
			| 'confirm'
			| 'incomplete'
			| 'conflict'
			| 'unavailable'
			| undefined;
		reloadHref?: string;
	} = $props();
</script>

<div aria-live="polite">
	<!-- The limit, the copy and publishing say what to do next to their own field. -->
	{#if failure && !['limit', 'copy', 'confirm', 'incomplete'].includes(failure)}
		<div role="alert" class="flex max-w-[60ch] flex-col gap-3 border-l-4 border-danger pl-3">
			<p class="font-semibold">
				{failure === 'conflict'
					? m.wizard_conflict()
					: failure === 'unavailable'
						? m.wizard_unavailable()
						: m.wizard_invalid()}
			</p>
			{#if failure === 'conflict' && reloadHref}
				<a
					href={resolve(reloadHref as Href)}
					data-sveltekit-reload
					class="font-semibold underline underline-offset-4">{m.wizard_reload()}</a
				>
			{/if}
		</div>
	{/if}
</div>
