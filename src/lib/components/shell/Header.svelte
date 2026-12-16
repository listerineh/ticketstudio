<script lang="ts">
	// The top bar: the brand home, the areas this visitor can use, a one-tap language switch and
	// the account action. One row from 320 px, so the show starts right under it on a phone.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Logo } from '#lib/brand/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import LanguageLinks from './LanguageLinks.svelte';

	let { user }: { user: { studio: boolean; tickets: boolean; email?: string } | null } = $props();

	const here = $derived(deLocalizeHref(page.url.pathname));
	const link = (path: string) => resolve(localizeHref(path) as Path);
	const nav = $derived([
		...(user?.tickets ? [{ path: '/orders', label: m.nav_tickets }] : []),
		...(user?.studio ? [{ path: '/studio', label: m.nav_studio }] : [])
	]);
	// Logging in from a page brings the visitor back to it; not from the account pages themselves.
	const loginHref = $derived(
		resolve(
			(localizeHref('/auth/login') +
				(here.startsWith('/auth/')
					? ''
					: `?next=${encodeURIComponent(page.url.pathname + page.url.search)}`)) as Path
		)
	);
	const item =
		'inline-flex min-h-11 items-center text-sm font-semibold tracking-wide uppercase underline-offset-4 hover:underline';
</script>

<header class="border-b border-line">
	<div class="page flex h-14 items-center gap-4 sm:gap-5">
		<a href={link('/')} class="-my-2 py-2" aria-current={here === '/' ? 'page' : undefined}>
			<!-- More items in the bar (the studio link) means the name gives way sooner. -->
			<Logo size="s" hideNameBelow={nav.length ? 400 : 360} />
		</a>
		{#if here === '/studio' || here.startsWith('/studio/')}
			<!-- The area (a4, P3): a business sees it is in the back office; the logo is the storefront's. -->
			<span class="-ml-2 text-sm font-semibold tracking-wide text-muted uppercase sm:-ml-3"
				>{m.nav_studio()}</span
			>
		{/if}
		{#if nav.length}
			<nav aria-label={m.nav_main()} class="ml-auto">
				<ul class="flex gap-5">
					{#each nav as entry (entry.path)}
						{@const current = here === entry.path || here.startsWith(`${entry.path}/`)}
						<li>
							<a
								href={link(entry.path)}
								aria-current={current ? 'page' : undefined}
								class="{item} aria-[current]:underline">{entry.label()}</a
							>
						</li>
					{/each}
				</ul>
			</nav>
		{/if}
		<LanguageLinks only="others" class="text-sm {nav.length ? '' : 'ml-auto'}" />
		{#if user}
			{#if user.email}
				<!-- Who is signed in (a4, P2), from 1024 px: a phone's row is full. -->
				<span class="hidden max-w-56 truncate text-sm text-muted lg:inline" title={user.email}
					>{user.email}</span
				>
			{/if}
			<form method="POST" action={link('/auth/logout')}>
				<button type="submit" class={item}>{m.auth_logout()}</button>
			</form>
		{:else}
			<a href={loginHref} class={item} aria-current={here === '/auth/login' ? 'page' : undefined}
				>{m.auth_login()}</a
			>
		{/if}
	</div>
</header>
