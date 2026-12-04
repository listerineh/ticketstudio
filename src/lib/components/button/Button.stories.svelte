<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { Ticket, ArrowRight } from '@lucide/svelte';
	import Button from './Button.svelte';

	const { Story } = defineMeta({
		title: 'Design system/Button',
		component: Button,
		args: { variant: 'action', size: 'md', full: false, loading: false, disabled: false },
		argTypes: {
			variant: { control: 'inline-radio', options: ['action', 'band', 'outline', 'ghost'] },
			ink: { control: 'inline-radio', options: ['pink', 'green', 'orange'] },
			size: { control: 'inline-radio', options: ['md', 'lg'] }
		}
	});
</script>

<Story name="Action">
	{#snippet template({ children, ...args })}
		<Button {...args}>Choose seats</Button>
	{/snippet}
</Story>

<Story name="Action, full width, large" args={{ full: true, size: 'lg' }}>
	{#snippet template({ children, ...args })}
		<Button {...args} icon={Ticket}>Choose seats</Button>
	{/snippet}
</Story>

<Story name="Bands">
	{#snippet template()}
		<div class="flex flex-col gap-0">
			<Button variant="band" ink="pink" full>Tonight in Quito</Button>
			<Button variant="band" ink="orange" full>Sat 14 Feb</Button>
			<Button variant="band" ink="green" full icon={ArrowRight}>Teatro Capitol</Button>
		</div>
	{/snippet}
</Story>

<Story name="On a band">
	{#snippet template()}
		<div class="flex items-center justify-between gap-4 bg-band-action px-4 py-3 text-band-text">
			<span class="font-semibold">9:41 left</span>
			<Button variant="onBand">Release</Button>
		</div>
	{/snippet}
</Story>

<Story name="Outline and ghost">
	{#snippet template()}
		<div class="flex flex-wrap items-center gap-4">
			<Button variant="outline">Release seats</Button>
			<Button variant="ghost">See the venue</Button>
		</div>
	{/snippet}
</Story>

<Story name="Loading" args={{ loading: true }}>
	{#snippet template({ children, ...args })}
		<Button {...args}>Holding seats</Button>
	{/snippet}
</Story>

<Story name="Disabled" args={{ disabled: true }}>
	{#snippet template({ children, ...args })}
		<Button {...args}>Choose seats</Button>
	{/snippet}
</Story>

<Story name="As a link">
	{#snippet template()}
		<Button href="/events/sample">See the event</Button>
	{/snippet}
</Story>
