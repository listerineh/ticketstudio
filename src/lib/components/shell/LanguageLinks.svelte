<script lang="ts">
	// Links to this same page in each language. Switching reloads the page: <html lang> and every
	// message come from the server render, not a client navigation.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { type Locale, getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';

	let {
		only = 'all',
		class: className = ''
	}: {
		/** `others` lists only the languages the page is not in (the compact header switch). */
		only?: 'all' | 'others';
		class?: string;
	} = $props();

	// Each language's name in itself, so a reader finds theirs.
	const names: Record<string, string> = { en: 'English', es: 'Español' };
	const shown = $derived(only === 'all' ? locales : locales.filter((l) => l !== getLocale()));
	const href = (locale: Locale) =>
		resolve((localizeHref(page.url.pathname, { locale }) + page.url.search) as Path);
</script>

<ul class="flex gap-4 {className}">
	{#each shown as locale (locale)}
		<li>
			<a
				href={href(locale)}
				hreflang={locale}
				lang={locale}
				data-sveltekit-reload
				aria-current={locale === getLocale() ? 'true' : undefined}
				class="inline-flex min-h-11 items-center underline-offset-4 hover:underline aria-[current]:font-semibold aria-[current]:underline"
				>{names[locale]}</a
			>
		</li>
	{/each}
</ul>
