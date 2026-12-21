<script lang="ts">
	// The top bar (desktop pass a5): the brand home and the area's name on the left; on the right,
	// from 1024 px, the areas this visitor can use, then the menu. The menu is an HTML popover
	// (the browser opens it, closes it on Esc or an outside click and moves focus, with or without
	// JavaScript), a panel with the pages, the language and theme, and the account.
	import { Menu, X } from '@lucide/svelte';
	import type { Href } from '#lib/href.js';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Logo } from '#lib/brand/index.js';
	import type { Theme } from '#lib/design/theme.js';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import LanguageLinks from './LanguageLinks.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import type { ShellLabels } from './labels.js';

	let {
		user,
		theme,
		shell
	}: {
		user: { studio: boolean; admin?: boolean; tickets: boolean; email?: string } | null;
		theme: Theme;
		/** The menu's fixed labels, rendered by the root layout's server load. */
		shell: ShellLabels;
	} = $props();

	let panel: HTMLElement | undefined = $state();
	// A link in the panel navigates on the client; the popover would stay open over the new page.
	afterNavigate(() => panel?.hidePopover?.());

	const here = $derived(deLocalizeHref(page.url.pathname));
	const within = (area: string) => here === area || here.startsWith(`${area}/`);
	// The signed-in area this page is in, if any: its name follows the logo (a4, P3).
	const area = $derived(
		within('/studio') ? m.nav_studio() : within('/admin') ? m.nav_admin() : undefined
	);
	const link = (path: string) => resolve(localizeHref(path) as Href);
	const current = (path: string) =>
		(path === '/' ? here === '/' : here === path || here.startsWith(`${path}/`))
			? 'page'
			: undefined;
	const nav = $derived([
		...(user?.tickets ? [{ path: '/orders', label: m.nav_tickets }] : []),
		...(user?.studio ? [{ path: '/studio', label: m.nav_studio }] : []),
		...(user?.admin ? [{ path: '/admin', label: m.nav_admin }] : [])
	]);
	// Logging in from a page brings the visitor back to it; not from the account pages themselves.
	const loginHref = $derived(
		resolve(
			(localizeHref('/auth/login') +
				(here.startsWith('/auth/')
					? ''
					: `?next=${encodeURIComponent(page.url.pathname + page.url.search)}`)) as Href
		)
	);
</script>

<!-- The same links in the bar (from 1024 px) and in the panel, in each one's look. -->
{#snippet links(list: { path: string; label: () => string }[], look: string, row: string)}
	<ul class={row}>
		{#each list as entry (entry.path)}
			<li>
				<a href={link(entry.path)} aria-current={current(entry.path)} class={look}
					>{entry.label()}</a
				>
			</li>
		{/each}
	</ul>
{/snippet}

<header class="shell-bar border-b border-line">
	<!-- In an area, from 1024 px, the bar runs the window's width: the logo over the sidebar (S2). -->
	<div class="page flex h-14 items-center gap-4 sm:gap-5" class:studio-bar={area}>
		<a href={link('/')} class="-my-2 py-2" aria-current={current('/')}>
			<Logo size="s" hideNameBelow={360} />
		</a>
		{#if area}
			<!-- The area (a4, P3): its user sees they are in the back office; the logo is the storefront's. -->
			<span class="-ml-2 text-sm font-semibold tracking-wide text-muted uppercase sm:-ml-3"
				>{area}</span
			>
		{/if}
		<div class="ml-auto flex items-center gap-6">
			{#if nav.length}
				<nav aria-label={m.nav_main()} class="bar-nav hidden lg:block">
					{@render links(nav, 'bar-item', 'flex gap-6')}
				</nav>
			{/if}
			<button type="button" popovertarget="menu" class="bar-item bar-menu">
				<Menu size={18} aria-hidden="true" />{shell.menu}
			</button>
		</div>
	</div>
	<div id="menu" popover bind:this={panel} class="menu" role="dialog" aria-label={shell.menu}>
		<div class="flex items-center justify-between">
			<p class="caption">{shell.menu}</p>
			<button
				type="button"
				popovertarget="menu"
				popovertargetaction="hide"
				aria-label={shell.close}
				class="menu-close"
			>
				<X size={20} aria-hidden="true" />
			</button>
		</div>
		<nav aria-label={shell.menu}>
			{@render links([{ path: '/', label: () => shell.boxOffice }, ...nav], 'menu-big', '')}
		</nav>
		<div>
			<p class="caption">{shell.language}</p>
			<nav aria-label={shell.language}><LanguageLinks /></nav>
		</div>
		<div>
			<p class="caption">{shell.theme}</p>
			<ThemeSwitch {theme} labels={shell} />
		</div>
		<div class="border-t border-line pt-6">
			<p class="caption">{shell.account}</p>
			{#if user}
				{#if user.email}<p class="mb-2 truncate text-muted">{user.email}</p>{/if}
				<form method="POST" action={link('/auth/logout')}>
					<button type="submit" class="bar-item">{shell.logout}</button>
				</form>
			{:else}
				<a href={loginHref} class="bar-item" aria-current={current('/auth/login')}>{shell.login}</a>
			{/if}
		</div>
	</div>
</header>
