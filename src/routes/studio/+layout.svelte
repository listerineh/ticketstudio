<script lang="ts">
	// The Studio's own row (desktop pass a4, P1): its two lists, the current one marked, on the
	// page grid under the top bar. Only the Studio loads it; its look is `.tabs` in layout.css.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const venues = $derived(deLocalizeHref(page.url.pathname).startsWith('/studio/venues'));
</script>

<nav aria-label={m.nav_studio()} class="tabs">
	<div class="page">
		<a href={resolve(localizeHref('/studio') as Path)} aria-current={venues ? undefined : 'page'}
			>{m.studio_nav_events()}</a
		>
		<a
			href={resolve(localizeHref('/studio/venues') as Path)}
			aria-current={venues ? 'page' : undefined}>{m.venues_title()}</a
		>
	</div>
</nav>
{@render children()}
