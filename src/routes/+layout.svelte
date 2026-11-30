<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Each language's name in itself, so a reader finds theirs. Switching language reloads the
	// page: <html lang> and every message come from the server render, not a client navigation.
	const names: Record<string, string> = { en: 'English', es: 'Español' };
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.app_name()}</title>
</svelte:head>

{@render children()}

<footer class="mx-auto flex max-w-3xl items-center justify-between px-6 py-8 text-sm">
	<span>{m.app_name()} · {m.powered_by()}</span>
	<nav aria-label={m.language_label()}>
		<ul class="flex gap-4">
			{#each locales as locale (locale)}
				<li>
					<a
						href={resolve(localizeHref(page.url.pathname, { locale }) as Path)}
						hreflang={locale}
						lang={locale}
						data-sveltekit-reload
						aria-current={locale === getLocale() ? 'true' : undefined}>{names[locale]}</a
					>
				</li>
			{/each}
		</ul>
	</nav>
</footer>
