<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import EventCard from './EventCard.svelte';

	const event = {
		name: 'Sample band live (sample data)',
		venue: 'Sample theatre',
		city: 'Cuenca',
		startsAt: '2027-03-07T01:30:00.000Z',
		currency: 'USD',
		fromCents: 1500
	};
	const { Story } = defineMeta({ title: 'Storefront/Event card', component: EventCard });
</script>

<Story name="Inks">
	{#snippet template()}
		<div class="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
			{#each ['hook', 'venue', 'action', 'date'] as const as ink (ink)}
				<EventCard {event} {ink} href="#" locale="en" fromLabel={(p) => `From ${p}`} />
			{/each}
		</div>
	{/snippet}
</Story>
