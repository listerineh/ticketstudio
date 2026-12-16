<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	let { children } = $props();
</script>

<!-- Account pages: one band, one column, the form and nothing else. -->
<div class="pb-16">
	<p
		class="band-inset bg-band-hook py-2.5 text-lg font-bold tracking-wide text-band-text uppercase"
	>
		{m.auth_band()}
	</p>
	<div class="page-narrow pt-6 [--narrow:25.5rem]">
		{@render children()}
	</div>
</div>
