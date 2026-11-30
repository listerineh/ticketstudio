<script lang="ts">
	// Story and test harness: its own toaster, so stories and tests never share state.
	import { Button } from '#lib/components/button/index.js';
	import { Toaster, ToasterStore } from '#lib/components/toast/index.js';

	let { duration = 6000 }: { duration?: number } = $props();
	const toaster = new ToasterStore();
</script>

<div class="flex flex-wrap gap-3">
	<Button
		variant="outline"
		onclick={() =>
			toaster.show(
				{ tone: 'success', title: 'Seats held', description: 'You have 10 minutes to pay.' },
				duration
			)}
	>
		Show a confirmation
	</Button>
	<Button
		variant="outline"
		onclick={() =>
			toaster.show({
				tone: 'error',
				title: 'Someone took seat C5',
				description: 'Pick another seat; the rest of your hold is safe.'
			})}
	>
		Show an error
	</Button>
</div>
<Toaster {toaster} dismissLabel="Dismiss" />
