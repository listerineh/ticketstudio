<script lang="ts">
	// Unpublish in the design system's Dialog (decision 6). The event's page imports this module
	// only when the admin asks to unpublish, so bits-ui's dialog stays out of its first load.
	import { Dialog } from '#lib/components/dialog/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import UnpublishForm from './UnpublishForm.svelte';

	let {
		open = $bindable(false),
		id,
		name
	}: { open?: boolean; id: string; name: string } = $props();
</script>

<Dialog
	bind:open
	title={m.admin_event_unpublish_title({ name })}
	description={m.admin_event_unpublish_body()}
	closeLabel={m.admin_unpublish_close()}
>
	<UnpublishForm {id} onclose={() => (open = false)} />
</Dialog>
