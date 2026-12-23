<script lang="ts">
	// The order waits for its buyer on the provider's page (C27): the time left, on the server's
	// clock, and the way back there. At zero the order is read again, and says what became of it.
	import { onMount } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { Button } from '#lib/components/button/index.js';
	import {
		LAST_MINUTE_MS,
		clockOffset,
		formatRemaining,
		remainingMs
	} from '#lib/components/hold-bar/countdown.js';
	import { m } from '#lib/paraglide/messages.js';

	let { url, expiresAt, serverNow }: { url: string; expiresAt: string; serverNow: number } =
		$props();

	// svelte-ignore state_referenced_locally
	let now = $state(serverNow);
	let offset = $state(0);
	onMount(() => {
		offset = clockOffset(serverNow, Date.now());
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});
	const left = $derived(remainingMs(expiresAt, offset, now));
	$effect(() => {
		if (left > 0) return;
		const timer = setTimeout(() => void refreshAll(), 1000);
		return () => clearTimeout(timer);
	});
</script>

<div class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
	{#if left > 0}<Button href={url} size="lg">{m.order_continue()}</Button>{/if}
	<p
		role="timer"
		aria-label={m.hold_timer_label()}
		class="numeric text-xl font-bold tabular-nums {left <= LAST_MINUTE_MS
			? 'underline decoration-2 underline-offset-4'
			: ''}"
	>
		{m.hold_left({ time: formatRemaining(left) })}
	</p>
</div>
