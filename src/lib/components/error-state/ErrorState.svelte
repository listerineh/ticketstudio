<script lang="ts">
	import { CircleAlert, RotateCw } from '@lucide/svelte';
	import Button from '#lib/components/button/Button.svelte';

	let {
		title,
		message,
		retryLabel,
		onretry,
		retrying = false
	}: {
		title: string;
		/** What went wrong and what to do about it. */
		message: string;
		retryLabel?: string;
		onretry?: () => void;
		retrying?: boolean;
	} = $props();
</script>

<section role="alert" class="flex flex-col items-start gap-3 bg-band-hook px-5 py-6 text-band-text">
	<CircleAlert size={32} aria-hidden="true" />
	<h2 class="font-display text-display-m leading-[var(--leading-display)] uppercase">{title}</h2>
	<p class="max-w-[60ch]">{message}</p>
	{#if onretry && retryLabel}
		<Button
			variant="outline"
			icon={RotateCw}
			loading={retrying}
			onclick={onretry}
			class="mt-2 border-band-text text-band-text hover:bg-band-text hover:text-band-hook"
		>
			{retryLabel}
		</Button>
	{/if}
</section>
