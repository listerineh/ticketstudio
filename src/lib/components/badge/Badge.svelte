<script lang="ts" module>
	export type BadgeTone = 'neutral' | 'pink' | 'green' | 'yellow' | 'live';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let { tone = 'neutral', children }: { tone?: BadgeTone; children: Snippet } = $props();

	const tones: Record<BadgeTone, string> = {
		neutral: 'border-[length:var(--border-width)] border-line-strong text-text',
		pink: 'bg-band-hook text-band-text',
		green: 'bg-band-venue text-band-text',
		yellow: 'bg-band-action text-band-text',
		live: 'bg-live text-band-text'
	};
</script>

<!--
	Orange is reserved for what is happening now (a running hold), so it is only `live`, and it carries
	a dot as well as a colour. Date bands are orange too, but they are bands, never badges.
-->
<span
	class="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-bold tracking-wider uppercase {tones[
		tone
	]}"
>
	{#if tone === 'live'}<span
			aria-hidden="true"
			class="h-2 w-2 rounded-full bg-band-text motion-safe:animate-pulse"
		></span>{/if}
	{@render children()}
</span>
