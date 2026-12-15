<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { Button } from '../button/index.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		url,
		title,
		actions
	}: {
		/** The address to share, absolute. No tracking parameters (spec decision 8). */
		url: string;
		/** What the share sheet names it: the event's name. */
		title: string;
		/** More buttons after Copy and Share, such as a link to the page itself. */
		actions?: Snippet;
	} = $props();

	// Copy and Share need the browser; the share sheet only where the system has one. Without
	// JavaScript the address stays a selectable line of text.
	let canCopy = $state(false);
	let canShare = $state(false);
	let said = $state<'copied' | 'failed' | null>(null);
	onMount(() => {
		canCopy = Boolean(navigator.clipboard?.writeText);
		canShare = typeof navigator.share === 'function';
	});

	async function copy() {
		said = null;
		try {
			await navigator.clipboard.writeText(url);
			said = 'copied';
		} catch {
			said = 'failed';
		}
	}
	async function share() {
		try {
			await navigator.share({ title, url });
		} catch {
			// Closing the sheet is not an error worth saying.
		}
	}
</script>

<!-- Share and copy a link (D4; F4 slice d): the Studio's event page and the public one. -->
<div class="flex flex-col gap-3">
	<p
		class="border-[length:var(--border-width)] border-line bg-ground-raised p-3 font-mono text-sm break-all select-all"
		data-public-url
	>
		{url}
	</p>
	<div class="flex flex-wrap gap-3">
		{#if canCopy}
			<Button type="button" onclick={copy}>{m.share_copy()}</Button>
		{/if}
		{#if canShare}
			<Button type="button" variant="outline" onclick={share}>{m.share_button()}</Button>
		{/if}
		{@render actions?.()}
	</div>
	<p role="status" class="text-sm font-semibold">
		{#if said === 'copied'}
			{m.share_copied()}
		{:else if said === 'failed'}
			{m.share_copy_failed()}
		{/if}
	</p>
</div>
