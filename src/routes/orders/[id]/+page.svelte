<script lang="ts">
	// The order (S6): what it is now, from the server, then live. While the payment is being
	// answered the page listens on the notifier (polling if it cannot) and reads the order again
	// when it changes; the new status is said in a live region.
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { Button } from '#lib/components/button/index.js';
	import { eventDate } from '#lib/format.js';
	import PriceLines from '#lib/orders/PriceLines.svelte';
	import { browserSocket, followOrder } from '#lib/orders/follow.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const locale = $derived(getLocale());
	const order = $derived(data.order);
	const pending = $derived(order.status === 'pending' || order.status === 'awaiting_payment');
	// A string, not the order: each refresh brings a new order object, and following must not
	// start again because of it (it did: every `ready` refreshed, and the refresh reopened it).
	const orderId = $derived(order.orderId);

	// Follow while it is being paid; a settled order (or leaving the page) stops it.
	$effect(() => {
		if (!pending) return;
		return followOrder({
			orderId,
			ticket: async () => {
				const response = await fetch(resolve('/orders/ws-ticket'), { method: 'POST' });
				if (!response.ok) return null;
				const body: unknown = await response.json();
				return body && typeof body === 'object' && 'url' in body && typeof body.url === 'string'
					? body.url
					: null;
			},
			open: browserSocket,
			refresh: () => refreshAll()
		});
	});

	const declined = $derived(
		order.status === 'cancelled' &&
			(order.cancellationReason === 'declined' || order.cancellationReason === 'invalid_token')
	);
	const title = $derived.by(() => {
		switch (order.status) {
			case 'pending':
			case 'awaiting_payment':
				return m.order_paying_title();
			case 'paid':
				return m.order_paid_title();
			case 'expired':
				return m.order_expired_title();
			case 'rejected':
				return m.order_rejected_title();
			case 'refunding':
			case 'refunded':
				return m.order_refunded_title();
			default:
				return declined ? m.order_declined_title() : m.order_failed_title();
		}
	});
	const body = $derived.by(() => {
		switch (order.status) {
			case 'pending':
			case 'awaiting_payment':
				return m.order_paying_body();
			case 'paid':
				return m.order_paid_body();
			case 'expired':
				return m.order_expired_body();
			case 'rejected':
				return m.order_rejected_body();
			case 'refunding':
			case 'refunded':
				return m.order_refunded_body();
			default:
				return data.retryHoldId ? m.order_retry_body() : m.order_failed_body();
		}
	});
	const eventHref = $derived(resolve(localizeHref(`/events/${data.event.slug}`) as Path));
	const retryHref = $derived(
		data.retryHoldId ? resolve(localizeHref(`/checkout/${data.retryHoldId}`) as Path) : null
	);
</script>

<svelte:head>
	<title>{title} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-2xl px-4 py-8 sm:px-6">
	<p class="text-sm text-muted">{m.order_number({ id: order.orderId.slice(0, 8) })}</p>
	<!-- The status is said when it changes: the region is on the page from the first render. -->
	<div role="status" aria-live="polite" class="mt-2">
		<h1 class="font-display text-4xl uppercase sm:text-5xl" data-status={order.status}>
			{title}
		</h1>
		<p class="mt-3 text-lg">{body}</p>
	</div>
	{#if pending}
		<div class="mt-4 h-1 w-full overflow-hidden bg-line" aria-hidden="true">
			<div class="h-full w-1/3 animate-pulse bg-action motion-reduce:animate-none"></div>
		</div>
	{/if}

	<section aria-labelledby="order-event" class="mt-8 border-y-2 border-line-strong py-4">
		<h2 id="order-event" class="text-xl font-bold">{data.event.name}</h2>
		<p class="text-muted">
			{eventDate(data.event.startsAt, locale)} · {data.event.venue.name}, {data.event.venue.city}
		</p>
		<p class="mt-3 font-semibold">{order.seats.join(', ')}</p>
		{#if order.totalCents !== null && order.currency}
			<div class="mt-2">
				<PriceLines
					subtotalCents={order.subtotalCents ?? order.totalCents}
					discountCents={order.discountCents}
					totalCents={order.totalCents}
					currency={order.currency}
					referral={order.referral}
				/>
			</div>
		{/if}
	</section>

	<div class="mt-8 flex flex-wrap gap-4">
		{#if retryHref}
			<Button href={retryHref} size="lg">{m.order_try_again()}</Button>
		{/if}
		<Button href={eventHref} variant={retryHref ? 'outline' : 'action'}>{m.checkout_back()}</Button>
	</div>
</div>
