<script lang="ts">
	// One designed page for every error. It shows our words, never the error's message or stack:
	// those can carry internals, and the visitor can't act on them anyway.
	import type { Path } from '$app/types';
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
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		{m.error_code({ status: page.status })}
	</p>
	<h1
		class="px-4 pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-pretty text-display-1 uppercase"
	>
		{copy.title}
	</h1>
	<p class="mx-auto mt-4 max-w-[65ch] px-5 text-lg text-pretty text-muted">
		{copy.message}
	</p>
	<div class="mx-auto mt-8 max-w-[65ch] px-5">
		<Button href={resolve(localizeHref('/') as Path)}>{m.error_home()}</Button>
	</div>
	{#if page.status === 403}
		<!-- A business owner signed in with their buyer account: one step to switch. -->
		<form
			method="POST"
			action={resolve(localizeHref('/auth/logout') as Path)}
			class="mx-auto mt-6 flex max-w-[65ch] flex-wrap items-center gap-x-2 px-5 text-muted"
		>
			{m.error_403_studio_note()}
			<button type="submit" class="min-h-11 font-semibold text-text underline underline-offset-4"
				>{m.auth_logout()}</button
			>
		</form>
	{/if}
</div>
