<script lang="ts">
	// One designed page for every error. It shows our words, never the error's message or stack:
	// those can carry internals, and the visitor can't act on them anyway.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';

	const missing = $derived(page.status === 404);
	const title = $derived(missing ? m.error_404_title() : m.error_title());
</script>

<svelte:head><title>{title} · {m.app_name()}</title></svelte:head>

<div class="pb-16">
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		{m.error_code({ status: page.status })}
	</p>
	<h1
		class="px-4 pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-pretty text-display-1 uppercase"
	>
		{title}
	</h1>
	<p class="mx-auto mt-4 max-w-[65ch] px-5 text-lg text-pretty text-muted">
		{missing ? m.error_404_message() : m.error_message()}
	</p>
	<div class="mx-auto mt-8 max-w-[65ch] px-5">
		<Button href={resolve(localizeHref('/') as Path)}>{m.error_home()}</Button>
	</div>
</div>
