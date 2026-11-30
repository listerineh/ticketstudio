<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	let { children } = $props();
</script>

<!-- Account pages: one band, one column, the form and nothing else. -->
<div class="pb-16">
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		{m.auth_band()}
	</p>
	<div class="mx-auto w-full max-w-md px-5 pt-6">
		{@render children()}
	</div>
</div>
