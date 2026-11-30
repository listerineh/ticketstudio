<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_studio()} · {m.app_name()}</title></svelte:head>

<!--
	The studio for businesses, a placeholder until phase 3 builds it.
-->
<div class="pb-16">
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		{m.studio_band()}
	</p>
	<h1
		class="px-4 pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-display-1 uppercase"
	>
		{m.nav_studio()}
	</h1>
	<p class="bg-band-date px-5 py-3 font-display text-display-m text-band-text uppercase">
		{m.studio_title()}
	</p>
	<p class="mx-auto mt-6 max-w-[65ch] px-5 text-lg text-pretty text-muted">{m.studio_lede()}</p>
</div>
