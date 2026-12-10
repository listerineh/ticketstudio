<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import BlockEditor from './BlockEditor.svelte';
	import { bigRoom, concert } from './fixtures.js';

	const { Story } = defineMeta({ title: 'Studio/Block editor' });
</script>

<Story name="Concert layout">
	{#snippet template()}<BlockEditor layout={concert} locale="en" />{/snippet}
</Story>

<Story name="2,000 seats" exportName="TwoThousandSeats">
	{#snippet template()}<BlockEditor layout={bigRoom} locale="en" />{/snippet}
</Story>

<Story name="Empty">
	{#snippet template()}<BlockEditor
			layout={{ id: 'empty', name: 'Empty', blocks: [] }}
			locale="en"
		/>{/snippet}
</Story>
