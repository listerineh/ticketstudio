<script lang="ts">
	// The footer (desktop pass a4, P4): per area, the way to the other one; in the box office, the
	// note that every event is sample data, so it is on every page. One row from 1024 px: the
	// credit and the links on the left, the language and the theme on the right.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import type { Theme } from '#lib/design/theme.js';
	import LanguageLinks from './LanguageLinks.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';

	let { theme }: { theme: Theme } = $props();

	const here = $derived(deLocalizeHref(page.url.pathname));
	const studio = $derived(here === '/studio' || here.startsWith('/studio/'));
	const link = (path: string) => resolve(localizeHref(path) as Path);
	const linkClass = 'font-semibold underline underline-offset-4 hover:text-muted';
</script>

<footer class="border-t border-line">
	<div class="page flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-6 text-sm">
		<div class="flex flex-col gap-2">
			<p>
				{m.app_name()} · {m.built_by()}
				<a href="https://listerineh.dev" rel="author" class={linkClass}>listerineh</a>
				· {m.powered_by()}
			</p>
			{#if studio}
				<p><a href={link('/')} class={linkClass}>{m.footer_box_office()}</a></p>
			{:else}
				<p class="max-w-[65ch] text-muted">
					{m.home_sample_notice()}
					<a href={link('/studio')} class="{linkClass} whitespace-nowrap text-text"
						>{m.footer_business()}</a
					>
				</p>
			{/if}
		</div>
		<div class="flex flex-wrap items-center gap-x-8 gap-y-3">
			<nav aria-label={m.language_label()}><LanguageLinks /></nav>
			<ThemeSwitch {theme} />
		</div>
	</div>
</footer>
