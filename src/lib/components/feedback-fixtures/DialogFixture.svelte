<script lang="ts">
	// Story and test harness: a dialog or sheet opened by a real Button.
	import { Button } from '#lib/components/button/index.js';
	import { Dialog } from '#lib/components/dialog/index.js';

	let { side = 'center', open = $bindable(false) }: { side?: 'center' | 'bottom'; open?: boolean } =
		$props();
</script>

<Dialog
	bind:open
	{side}
	title="Release your seats?"
	description="Row C, seats 4 and 5 go back on sale for everyone."
	closeLabel="Close"
>
	{#snippet trigger(props)}
		<Button {...props} variant="outline">Release seats</Button>
	{/snippet}
	<p>Your hold ends now. You can pick other seats right after.</p>
	{#snippet footer()}
		<Button full onclick={() => (open = false)}>Release them</Button>
		<Button variant="ghost" full onclick={() => (open = false)}>Keep my seats</Button>
	{/snippet}
</Dialog>
