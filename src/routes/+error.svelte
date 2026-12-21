<script lang="ts">
	// One designed page for every error. It shows our words, never the error's message or stack:
	// those can carry internals, and the visitor can't act on them anyway.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';

	// Our words per status; the error's own message never reaches the page.
	// A referral link whose code is unknown (/r/{code}, F5) says so in its own words.
	const copy = $derived(
		page.status === 404 && page.route.id === '/r/[code]'
			? { title: m.error_referral_title(), message: m.error_referral_message() }
			: page.status === 404
				? { title: m.error_404_title(), message: m.error_404_message() }
				: page.status === 429
					? { title: m.error_429_title(), message: m.error_429_message() }
					: page.status === 403
						? { title: m.error_403_title(), message: m.error_403_message() }
						: { title: m.error_title(), message: m.error_message() }
	);
</script>

<svelte:head><title>{copy.title} · {m.app_name()}</title></svelte:head>

<div class="pb-16">
	<p
		class="band-inset bg-band-hook py-2.5 text-lg font-bold tracking-wide text-band-text uppercase"
	>
		{m.error_code({ status: page.status })}
	</p>
	<h1
		class="band-inset pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-pretty text-display-1 uppercase [--band-pad:1rem]"
	>
		{copy.title}
	</h1>
	<p class="page-narrow mt-4 text-lg text-pretty text-muted [--narrow:65ch]">
		{copy.message}
	</p>
	<div class="page-narrow mt-8 [--narrow:65ch]">
		<Button href={resolve(localizeHref('/') as Href)}>{m.error_home()}</Button>
	</div>
	{#if page.status === 403}
		<!-- A business owner signed in with their buyer account: one step to switch. -->
		<form
			method="POST"
			action={resolve(localizeHref('/auth/logout') as Href)}
			class="page-narrow mt-6 flex flex-wrap items-center gap-x-2 text-muted [--narrow:65ch]"
		>
			{m.error_403_studio_note()}
			<button type="submit" class="min-h-11 font-semibold text-text underline underline-offset-4"
				>{m.auth_logout()}</button
			>
		</form>
	{/if}
</div>
