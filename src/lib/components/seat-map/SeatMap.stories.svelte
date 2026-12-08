<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { blocksOf } from '#lib/api/layout.js';
	import { availabilityFor, largeEvent, mixedEvent } from '../../../mocks/venues.js';
	import SeatLegend from './SeatLegend.svelte';
	import SeatMap from './SeatMap.svelte';
	import { type SeatedLayout, layoutBlocks } from './seat-model.js';

	const platea = layoutBlocks(blocksOf(mixedEvent.seatMap))[0] as SeatedLayout;
	const sala = layoutBlocks(blocksOf(largeEvent.seatMap))[0] as SeatedLayout;
	const mixed = new Map(Object.entries(availabilityFor(mixedEvent).seats));
	const large = new Map(Object.entries(availabilityFor(largeEvent).seats));

	const { Story } = defineMeta({ title: 'Storefront/Seat map' });
</script>

<Story name="Theatre block">
	{#snippet template()}
		<div class="flex flex-col gap-4">
			<SeatLegend />
			<SeatMap layout={platea} states={mixed} currency="USD" locale="en" />
		</div>
	{/snippet}
</Story>

<Story name="Checking availability">
	{#snippet template()}<SeatMap
			layout={platea}
			states={null}
			currency="USD"
			locale="en"
		/>{/snippet}
</Story>

<Story name="2,000 seats" exportName="TwoThousandSeats">
	{#snippet template()}<SeatMap layout={sala} states={large} currency="USD" locale="en" />{/snippet}
</Story>
