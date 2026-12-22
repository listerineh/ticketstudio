<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconComponent } from '../icon.js';

	let {
		title,
		body,
		icon: Icon,
		action,
		level = 2
	}: {
		title: string;
		body?: string;
		icon?: IconComponent;
		/** The next move, usually a Button. */
		action?: Snippet;
		/** 1 when it is all the page shows, so the page still has its main heading. */
		level?: 1 | 2;
	} = $props();
</script>

<section
	class="flex flex-col items-start gap-3 border-[length:var(--border-width)] border-line px-5 py-8"
>
	{#if Icon}<Icon size={32} aria-hidden="true" class="text-muted" />{/if}
	<svelte:element
		this={level === 1 ? 'h1' : 'h2'}
		class="font-display text-display-m leading-[var(--leading-display)] uppercase"
		>{title}</svelte:element
	>
	{#if body}<p class="max-w-[60ch] text-muted">{body}</p>{/if}
	{#if action}<div class="mt-2">{@render action()}</div>{/if}
</section>
