<script lang="ts">
	// The admin console's frame (F6 slice a): the shared area shell with the console's sections.
	// Businesses is the console's home; the event, audit and report sections come with their slices.
	import AreaShell from '#lib/components/shell/AreaShell.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const sections = $derived([{ path: '/admin', label: m.admin_nav_businesses(), current: true }]);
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
