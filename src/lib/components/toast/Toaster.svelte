<script lang="ts">
	import { CircleAlert, CircleCheck, Info, X } from '@lucide/svelte';
	import { toaster as defaultToaster, type Toaster, type ToastTone } from './toaster.svelte.js';

	let {
		toaster = defaultToaster,
		dismissLabel
	}: {
		toaster?: Toaster;
		/** Accessible name of each toast's close button, translated by the caller. */
		dismissLabel: string;
	} = $props();

	const icons = { info: Info, success: CircleCheck, error: CircleAlert };
	const bands: Record<ToastTone, string> = {
		info: 'bg-band-venue',
		success: 'bg-band-venue',
		error: 'bg-band-hook'
	};
	const polite = $derived(toaster.items.filter((t) => t.tone !== 'error'));
	const urgent = $derived(toaster.items.filter((t) => t.tone === 'error'));
</script>

{#snippet list(items: typeof toaster.items)}
	{#each items as toast (toast.id)}
		{@const Icon = icons[toast.tone]}
		<li
			class="pointer-events-auto flex items-start gap-3 px-4 py-3 text-band-text {bands[
				toast.tone
			]}"
		>
			<Icon size={20} aria-hidden="true" class="mt-0.5 shrink-0" />
			<div class="min-w-0 flex-1">
				<p class="font-semibold">{toast.title}</p>
				{#if toast.description}<p class="text-sm">{toast.description}</p>{/if}
			</div>
			<button
				type="button"
				class="-m-2 flex h-11 w-11 shrink-0 items-center justify-center"
				aria-label={dismissLabel}
				onclick={() => toaster.dismiss(toast.id)}
			>
				<X size={20} aria-hidden="true" />
			</button>
		</li>
	{/each}
{/snippet}

<!--
	Two live regions that always exist, so screen readers announce what is added to them:
	status (polite) for confirmations, alert (assertive) for errors. Neither ever takes focus.
-->
<div
	class="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col gap-2 p-3 sm:right-4 sm:left-auto sm:w-96"
>
	<div role="alert"><ul class="flex flex-col gap-2">{@render list(urgent)}</ul></div>
	<div role="status"><ul class="flex flex-col gap-2">{@render list(polite)}</ul></div>
</div>
