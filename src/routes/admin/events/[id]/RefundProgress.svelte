<script lang="ts">
	// A cancelled event's refunds (F6 c5, C23), read again every 2 s while the page is visible until
	// none is left. Without JavaScript it shows the counts as they were when the page was made.
	import type { Href } from '#lib/href.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { documentVisibility, poll } from '#lib/components/seat-map/poll.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import {
		RECENT_MS,
		REFUNDS_EVERY_MS,
		type RefundCounts,
		allRefunded,
		refundsPath
	} from './refunds.js';

	let { id, counts, recent }: { id: string; counts: RefundCounts | null; recent: boolean } =
		$props();

	let latest = $state<RefundCounts | null>(null);
	const now = $derived(latest ?? counts);
	const count = (n: number) => new Intl.NumberFormat(getLocale()).format(n);

	onMount(() => {
		// The first reads of a fresh cancel, even with nothing left (see RECENT_MS).
		let atLeast = recent ? RECENT_MS / REFUNDS_EVERY_MS : 0;
		if (allRefunded(now) && atLeast === 0) return;
		const stop = poll(
			async () => {
				atLeast--;
				try {
					const res = await fetch(resolve(refundsPath(id) as Href));
					if (res.ok) latest = (await res.json()) as RefundCounts;
				} catch {
					// Offline for a moment: the last counts stay, and the next read says.
				}
				if (allRefunded(now) && atLeast <= 0) stop();
			},
			{ intervalMs: REFUNDS_EVERY_MS, visibility: documentVisibility() }
		);
		return stop;
	});
</script>

<div data-refunds={now ? `${now.refunded}/${now.orders}` : 'unknown'}>
	<p role="status" class="num font-bold">
		{#if now === null}
			{m.admin_refunds_unknown()}
		{:else if now.orders === 0}
			{m.admin_refunds_none()}
		{:else if allRefunded(now)}
			{m.admin_refunds_done({ orders: count(now.orders) })}
		{:else}
			{m.admin_refunds_progress({ refunded: count(now.refunded), orders: count(now.orders) })}
		{/if}
	</p>
	{#if now && now.orders > 0}
		<div class="mt-3 h-2 bg-line" aria-hidden="true">
			<div class="h-full bg-action" style:width="{(now.refunded / now.orders) * 100}%"></div>
		</div>
	{/if}
</div>
