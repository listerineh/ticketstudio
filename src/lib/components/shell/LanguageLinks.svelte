<script lang="ts">
	// Links to this same page in each language, as a segmented control: the current one filled,
	// like the theme switch's choice (`.seg` in layout.css). Switching reloads the page: <html lang>
	// and every message come from the server render, not a client navigation.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { type Locale, getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';

	// Each language's name in itself, so a reader finds theirs.
	const names: Record<string, string> = { en: 'English', es: 'Español' };
	const href = (locale: Locale) =>
		resolve((localizeHref(page.url.pathname, { locale }) + page.url.search) as Href);
</script>

<ul class="seg">
	{#each locales as locale (locale)}
		<li>
			<a
				href={href(locale)}
				hreflang={locale}
				lang={locale}
				data-sveltekit-reload
				aria-current={locale === getLocale() ? 'true' : undefined}>{names[locale]}</a
			>
		</li>
	{/each}
</ul>
