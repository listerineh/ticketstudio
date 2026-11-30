<script lang="ts">
	// The form-level message: announced when it appears, styled as the poster's warning band.
	import { CircleAlert } from '@lucide/svelte';

	let { message }: { message: string } = $props();
</script>

<p role="alert" class="flex items-start gap-2 bg-band-hook px-4 py-3 font-semibold text-band-text">
	<CircleAlert size={20} aria-hidden="true" class="mt-0.5 shrink-0" />
	<span>{message}</span>
</p>
