<script lang="ts">
	// The Studio's frame. From 1024 px a sidebar at the window's left edge (desktop pass S1, S2):
	// the area's sections at the top, the language, the theme and the account at the bottom, and
	// the pages in the column beside it. Below 1024 px the Studio's own row (a4, P1) instead, and
	// the header's menu for the rest. Only the Studio loads this, so only its routes pay for it
	// (S4); the preference and account labels come rendered from the root layout's server load.
	// The look is `.studio`, `.side` and `.tabs` in layout.css.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { LanguageLinks, ThemeSwitch } from '#lib/components/shell/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const link = (path: string) => resolve(localizeHref(path) as Path);
	const venues = $derived(deLocalizeHref(page.url.pathname).startsWith('/studio/venues'));
	const sections = $derived([
		{ path: '/studio', label: m.studio_nav_events(), current: !venues },
		{ path: '/studio/venues', label: m.venues_title(), current: venues }
	]);
</script>

<div class="studio">
	<div class="side">
		<nav aria-label={m.nav_studio()}>
			<ul>
				{#each sections as section (section.path)}
					<li>
						<a
							href={link(section.path)}
							aria-current={section.current ? 'page' : undefined}
							class="side-link">{section.label}</a
						>
					</li>
				{/each}
			</ul>
		</nav>
		<div class="side-foot">
			<div>
				<p class="caption">{data.shell.language}</p>
				<nav aria-label={data.shell.language}><LanguageLinks /></nav>
			</div>
			<div>
				<p class="caption">{data.shell.theme}</p>
				<ThemeSwitch theme={data.theme} labels={data.shell} />
			</div>
			<div class="border-t border-line pt-6">
				<p class="caption">{data.shell.account}</p>
				{#if data.user?.email}<p class="mb-2 truncate text-muted">{data.user.email}</p>{/if}
				<form method="POST" action={link('/auth/logout')}>
					<button type="submit" class="bar-item">{data.shell.logout}</button>
				</form>
			</div>
		</div>
	</div>
	<div class="studio-column">
		<nav aria-label={m.nav_studio()} class="tabs">
			<div class="page">
				{#each sections as section (section.path)}
					<a href={link(section.path)} aria-current={section.current ? 'page' : undefined}
						>{section.label}</a
					>
				{/each}
			</div>
		</nav>
		{@render children()}
	</div>
</div>
