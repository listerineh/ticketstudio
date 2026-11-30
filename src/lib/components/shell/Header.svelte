<script lang="ts">
	// The top bar: the brand home, the main navigation and a one-tap language switch. Kept to one
	// row from 320 px, so the show starts right under it on a phone.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Logo } from '#lib/brand/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import LanguageLinks from './LanguageLinks.svelte';

	const here = $derived(deLocalizeHref(page.url.pathname));
	const link = (path: string) => resolve(localizeHref(path) as Path);
	const nav = [{ path: '/studio', label: m.nav_studio }];
</script>

<header class="border-b border-line">
	<div class="mx-auto flex h-14 max-w-6xl items-center gap-5 px-4 sm:px-6">
		<a href={link('/')} class="-my-2 py-2" aria-current={here === '/' ? 'page' : undefined}>
			<Logo size="s" />
		</a>
		<nav aria-label={m.nav_main()} class="ml-auto">
			<ul class="flex gap-5">
				{#each nav as item (item.path)}
					{@const current = here === item.path || here.startsWith(`${item.path}/`)}
					<li>
						<a
							href={link(item.path)}
							aria-current={current ? 'page' : undefined}
							class="inline-flex min-h-11 items-center text-sm font-semibold tracking-wide uppercase underline-offset-4 hover:underline aria-[current]:underline"
							>{item.label()}</a
						>
					</li>
				{/each}
			</ul>
		</nav>
		<LanguageLinks only="others" class="text-sm" />
	</div>
</header>
