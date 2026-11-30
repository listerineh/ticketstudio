<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
</script>

<!--
	A placeholder home set in the chicha poster world, until the box office exists (phase 2).
	It shows the tokens at work: bands lettered in black, display lettering, the yellow action band.
-->
<main class="pb-16">
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		{m.home_band()}
	</p>
	<h1
		class="px-4 pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-display-1 uppercase"
	>
		{m.app_name()}
	</h1>
	<p class="bg-band-date px-5 py-3 font-display text-display-m text-band-text uppercase">
		{m.home_title()}
	</p>
	<p class="bg-band-venue px-5 py-2.5 text-base font-semibold text-band-text">
		{m.powered_by()}
	</p>
	<p class="mx-auto mt-6 max-w-[65ch] px-5 text-lg text-pretty text-muted">{m.home_lede()}</p>
</main>
