<script lang="ts">
	// A running hold at the top of My tickets: not an order yet, so it is the poster's yellow
	// action band, with the time left on the server's clock and Pay. When the time runs out the
	// page reads the list again and the hold is gone from it.
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { Button } from '#lib/components/button/index.js';
	import { clockOffset, formatRemaining, remainingMs } from '#lib/components/hold-bar/countdown.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		event,
		when,
		lines,
		total,
		expiresAt,
		serverNow,
		payHref
	}: {
		event: string;
		/** Date and venue, formatted. */
		when: string;
		lines: string;
		total: string;
		expiresAt: string;
		serverNow: number;
		payHref: string;
	} = $props();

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
		const timer = setTimeout(() => invalidateAll(), 1000);
		return () => clearTimeout(timer);
	});
</script>

<article
	class="flex flex-wrap items-center gap-x-6 gap-y-3 border-2 border-band-text bg-band-action px-4 py-3 text-band-text sm:px-5"
>
	<!-- Phones: what is held across the band, then the time left and Pay on one line. -->
	<div class="min-w-0 basis-full sm:flex-1 sm:basis-0">
		<h3 class="font-display text-xl uppercase">{event}</h3>
		<p class="text-sm">{when}</p>
		<p class="numeric mt-1 font-semibold">{lines} · {total}</p>
	</div>
	<p
		role="timer"
		aria-label={m.hold_timer_label()}
		class="numeric flex-1 text-2xl font-bold sm:flex-none"
	>
		{m.hold_left({ time: formatRemaining(left) })}
	</p>
	{#if left > 0}<Button href={payHref} variant="onBand">{m.orders_pay()}</Button>{/if}
</article>
