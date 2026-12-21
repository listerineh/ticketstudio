<script lang="ts">
	// The frame of a signed-in area, the Studio's and the admin console's (F6 slice a, decision 3).
	// From 1024 px a sidebar at the window's left edge (desktop pass S1, S2): the area's sections
	// at the top, the language, the theme and the account at the bottom, and the pages in the
	// column beside it. Below 1024 px a row of the sections instead (a4, P1), and the header's
	// menu for the rest. Only the areas load this, so only their routes pay for it (S4); the
	// preference and account labels come rendered from the root layout's server load. The look is
	// `.studio`, `.side` and `.tabs` in layout.css.
	import type { Snippet } from 'svelte';
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import type { Theme } from '#lib/design/theme.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import LanguageLinks from './LanguageLinks.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import type { ShellLabels } from './labels.js';

	export interface Section {
		path: string;
		label: string;
		current: boolean;
	}

	let {
		name,
		sections,
		shell,
		theme,
		email,
		other,
		children
	}: {
		/** The area's name, for its navigation's label. */
		name: string;
		sections: Section[];
		shell: ShellLabels;
		theme: Theme;
		email?: string;
		/** The other area this account can open, linked from the account block. */
		other?: { path: string; label: string };
		children: Snippet;
	} = $props();

	const link = (path: string) => resolve(localizeHref(path) as Href);
</script>

<div class="studio">
	<div class="side">
		<nav aria-label={name}>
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
				<p class="caption">{shell.language}</p>
				<nav aria-label={shell.language}><LanguageLinks /></nav>
			</div>
			<div>
				<p class="caption">{shell.theme}</p>
				<ThemeSwitch {theme} labels={shell} />
			</div>
			<div class="border-t border-line pt-6">
				<p class="caption">{shell.account}</p>
				{#if email}<p class="mb-2 truncate text-muted">{email}</p>{/if}
				{#if other}
					<a href={link(other.path)} class="bar-item mb-2">{other.label}</a>
				{/if}
				<form method="POST" action={link('/auth/logout')}>
					<button type="submit" class="bar-item">{shell.logout}</button>
				</form>
			</div>
		</div>
	</div>
	<div class="studio-column">
		<nav aria-label={name} class="tabs">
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
