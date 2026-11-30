<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import TokenSheet from './TokenSheet.svelte';

	const { Story } = defineMeta({
		title: 'Design system/Tokens',
		component: TokenSheet,
		parameters: { layout: 'padded' }
	});
</script>

<Story name="Sheet" />
