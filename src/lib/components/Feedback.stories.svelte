<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { Ticket } from '@lucide/svelte';
	import { Badge } from './badge/index.js';
	import { Button } from './button/index.js';
	import { EmptyState } from './empty-state/index.js';
	import { ErrorState } from './error-state/index.js';
	import { Skeleton } from './skeleton/index.js';
	import DialogFixture from './feedback-fixtures/DialogFixture.svelte';
	import ToastFixture from './feedback-fixtures/ToastFixture.svelte';

	const { Story } = defineMeta({ title: 'Design system/Feedback' });
</script>

<Story name="Toasts">
	{#snippet template()}<ToastFixture />{/snippet}
</Story>

<Story name="Dialog">
	{#snippet template()}<DialogFixture />{/snippet}
</Story>

<Story name="Sheet (phones)" parameters={{ viewport: { defaultViewport: 'mobile1' } }}>
	{#snippet template()}<DialogFixture side="bottom" />{/snippet}
</Story>

<Story name="Loading">
	{#snippet template()}<Skeleton lines={4} label="Loading events" />{/snippet}
</Story>

<Story name="Empty">
	{#snippet template()}
		<EmptyState
			title="No shows on sale yet"
			body="New dates land here the moment an organizer publishes them."
			icon={Ticket}
		>
			{#snippet action()}<Button variant="outline">Browse all events</Button>{/snippet}
		</EmptyState>
	{/snippet}
</Story>

<Story name="Error">
	{#snippet template()}
		<ErrorState
			title="The box office is not answering"
			message="We could not load the seats. Your hold is safe; try again in a moment."
			retryLabel="Try again"
			onretry={() => {}}
		/>
	{/snippet}
</Story>

<Story name="Badges">
	{#snippet template()}
		<div class="flex flex-wrap gap-2">
			<Badge>Sample data</Badge>
			<Badge tone="pink">Tonight</Badge>
			<Badge tone="green">On sale</Badge>
			<Badge tone="pink">Few left</Badge>
			<Badge tone="yellow">Your pick</Badge>
			<Badge tone="live">Held · 9:41</Badge>
		</div>
	{/snippet}
</Story>
