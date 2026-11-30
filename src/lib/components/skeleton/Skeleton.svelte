<script lang="ts">
	let {
		lines = 3,
		label
	}: {
		lines?: number;
		/** Announced once while loading, e.g. "Loading events". */
		label: string;
	} = $props();
</script>

<!-- The bars are decoration; the label tells assistive tech what is loading. -->
<div role="status" aria-live="polite" class="flex flex-col gap-3">
	<span class="sr-only">{label}</span>
	{#each { length: lines }, i (i)}
		<span
			aria-hidden="true"
			class="block h-5 bg-line motion-safe:animate-pulse"
			style:width="{i === lines - 1 ? 60 : 100}%"
		></span>
	{/each}
</div>
