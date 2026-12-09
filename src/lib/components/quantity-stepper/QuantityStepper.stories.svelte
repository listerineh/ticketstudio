<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import QuantityStepper from './QuantityStepper.svelte';

	const labels = { label: 'Standing places', lessLabel: 'One fewer', moreLabel: 'One more' };

	const { Story } = defineMeta({
		title: 'Design system/Quantity stepper'
	});
</script>

<Story name="In range">
	{#snippet template()}<QuantityStepper
			{...labels}
			value={2}
			max={6}
			hint="Up to 6 per order"
		/>{/snippet}
</Story>

<Story name="At the minimum">
	{#snippet template()}<QuantityStepper
			{...labels}
			value={0}
			max={6}
			hint="47 places left"
		/>{/snippet}
</Story>

<Story name="At the maximum">
	{#snippet template()}<QuantityStepper
			{...labels}
			value={6}
			max={6}
			hint="Up to 6 per order"
		/>{/snippet}
</Story>

<Story name="One per account">
	{#snippet template()}<QuantityStepper
			{...labels}
			value={1}
			max={1}
			hint="One ticket per account"
		/>{/snippet}
</Story>
