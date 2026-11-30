<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import BrandSheet from './BrandSheet.svelte';
	import Logo from './Logo.svelte';

	const { Story } = defineMeta({ title: 'Brand/Logo' });
</script>

<Story name="Sheet">
	{#snippet template()}<BrandSheet />{/snippet}
</Story>

<Story name="Lockup">
	{#snippet template()}<Logo size="l" endorsement="Powered by ticketmesh" />{/snippet}
</Story>
