<script lang="ts">
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { Footer, Header } from '#lib/components/shell/index.js';
	import './layout.css';
	// The fonts of the first paint, fetched with the HTML instead of after the stylesheet.
	import antonLatin from '@fontsource/anton/files/anton-latin-400-normal.woff2?url';
	import geistLatin from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// Page changes cross-fade where the browser has View Transitions (desktop pass M2); the bar
	// and the Studio's sidebar stay put (their view-transition-name in layout.css). The new page
	// is in the DOM as soon as it loads; only the old one's snapshot fades over it (M3).
	onNavigate((navigation) => {
		if (!document.startViewTransition) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<link rel="preload" href={antonLatin} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={geistLatin} as="font" type="font/woff2" crossorigin="anonymous" />
	<title>{m.app_name()}</title>
	<!-- The share card: a page's own image (`ogImage` in its data), or the default ticket. -->
	<meta property="og:site_name" content={m.app_name()} />
	<meta
		property="og:image"
		content={new URL(page.data.ogImage?.url ?? '/og-default.png', page.url.origin).href}
	/>
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={page.data.ogImage?.alt ?? m.og_default_alt()} />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<!-- The first stop for keyboard users: past the header, straight to the page. -->
<a
	href="#main"
	class="sr-only z-50 bg-action px-4 py-3 font-semibold text-action-text focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
	>{m.skip_to_content()}</a
>

<div class="app flex min-h-dvh flex-col">
	<Header user={data.user} theme={data.theme} shell={data.shell} />
	<main id="main" tabindex="-1" class="flex-1 outline-none">
		{@render children()}
	</main>
	<Footer notice={data.notice} shell={data.shell} />
</div>
