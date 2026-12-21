<script lang="ts">
	// The Studio's frame: the shared area shell (F6 slice a) with the Studio's sections.
	import { page } from '$app/state';
	import AreaShell from '#lib/components/shell/AreaShell.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref } from '#lib/paraglide/runtime.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const venues = $derived(deLocalizeHref(page.url.pathname).startsWith('/studio/venues'));
	const sections = $derived([
		{ path: '/studio', label: m.studio_nav_events(), current: !venues },
		{ path: '/studio/venues', label: m.venues_title(), current: venues }
	]);
</script>

<AreaShell
	name={m.nav_studio()}
	{sections}
	shell={data.shell}
	theme={data.theme}
	email={data.user?.email}
	other={data.user?.admin ? { path: '/admin', label: m.nav_admin() } : undefined}
>
	{@render children()}
</AreaShell>
