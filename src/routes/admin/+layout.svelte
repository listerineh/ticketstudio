<script lang="ts">
	// The admin console's frame (F6 slice a): the shared area shell with the console's sections.
	// Businesses is the console's home; Events and Audit came with slice b, Reports and Problems with slice d.
	import AreaShell from '#lib/components/shell/AreaShell.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	import { page } from '$app/state';
	import { deLocalizeHref } from '#lib/paraglide/runtime.js';

	let { children, data }: LayoutProps = $props();

	const here = $derived(deLocalizeHref(page.url.pathname));
	const sections = $derived([
		{ path: '/admin', label: m.admin_nav_businesses(), current: here === '/admin' },
		{
			path: '/admin/events',
			label: m.admin_nav_events(),
			current: here.startsWith('/admin/events')
		},
		{
			path: '/admin/reports',
			label: m.admin_nav_reports(),
			current: here === '/admin/reports'
		},
		{
			path: '/admin/problems',
			label: m.admin_nav_problems(),
			current: here === '/admin/problems'
		},
		{ path: '/admin/audit', label: m.admin_nav_audit(), current: here === '/admin/audit' }
	]);
</script>

<AreaShell
	name={m.nav_admin()}
	{sections}
	shell={data.shell}
	theme={data.theme}
	email={data.user?.email}
	other={data.user?.business ? { path: '/studio', label: m.nav_studio() } : undefined}
>
	{@render children()}
</AreaShell>
