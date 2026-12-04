<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import HoldBar from './HoldBar.svelte';

	const now = Date.now();
	const base = {
		holdId: '00000000-0000-4000-8000-0000000000a1',
		serverNow: now,
		seats: 'Platea A-2, Platea A-3',
		seatIds: ['platea-A-2', 'platea-A-3'],
		total: '$70',
		releaseAction: '?/release'
	};

	const { Story } = defineMeta({
		title: 'Storefront/Hold bar',
		parameters: { layout: 'fullscreen' }
	});
</script>

<Story name="Ten minutes">
	{#snippet template()}<HoldBar
			{...base}
			expiresAt={new Date(now + 10 * 60_000).toISOString()}
		/>{/snippet}
</Story>

<Story name="Last minute">
	{#snippet template()}<HoldBar
			{...base}
			expiresAt={new Date(now + 45_000).toISOString()}
		/>{/snippet}
</Story>

<Story name="Six seats, long names">
	{#snippet template()}<HoldBar
			{...base}
			seats="Platea A-2, Platea A-3, Platea A-4, Platea A-6, Platea B-2, Platea B-3"
			total="$210"
			expiresAt={new Date(now + 7 * 60_000).toISOString()}
		/>{/snippet}
</Story>
