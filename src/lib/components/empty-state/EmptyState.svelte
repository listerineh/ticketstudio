<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconComponent } from '../icon.js';

	let {
		title,
		body,
		icon: Icon,
		action
	}: {
		title: string;
		body?: string;
		icon?: IconComponent;
		/** The next move, usually a Button. */
		action?: Snippet;
	} = $props();
</script>

<section
	class="flex flex-col items-start gap-3 border-[length:var(--border-width)] border-line px-5 py-8"
>
	{#if Icon}<Icon size={32} aria-hidden="true" class="text-muted" />{/if}
	<h2 class="font-display text-display-m leading-[var(--leading-display)] uppercase">{title}</h2>
	{#if body}<p class="max-w-[60ch] text-muted">{body}</p>{/if}
	{#if action}<div class="mt-2">{@render action()}</div>{/if}
</section>
