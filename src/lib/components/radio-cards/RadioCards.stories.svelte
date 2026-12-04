<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import RadioCards from './RadioCards.svelte';

	const cards = [
		{ value: 'tok_ok', label: 'Approved card', description: 'Pays at once.' },
		{
			value: 'tok_declined',
			label: 'Declined card',
			description: 'The bank says no; your seats stay held.'
		},
		{ value: 'tok_flaky', label: 'Unstable card', description: 'Fails twice, then pays.' }
	];

	const { Story } = defineMeta({
		title: 'Design system/RadioCards',
		component: RadioCards,
		args: { legend: 'Card', name: 'card', options: cards, value: 'tok_ok' }
	});
</script>

<Story name="Sample cards" />

<Story name="With a hint" args={{ hint: 'Sample cards: no real payment is made.' }} />

<Story name="Nothing chosen" args={{ value: '' }} />

<Story
	name="One disabled"
	args={{ options: [cards[0], { ...cards[1], disabled: true }, cards[2]] }}
/>
