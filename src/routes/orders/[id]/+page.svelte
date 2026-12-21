<script lang="ts">
	// The order (S6): what it is now, from the server, then live. While the payment is being
	// answered the page listens on the notifier (polling if it cannot) and reads the order again
	// when it changes; the new status is said in a live region.
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Href } from '#lib/href.js';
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
	// No link when the event is off sale (b5a): the way back is My tickets.
	const eventHref = $derived(
		resolve(localizeHref(data.event?.slug ? `/events/${data.event.slug}` : '/orders') as Href)
	);
	const retryHref = $derived(
		data.retryHoldId ? resolve(localizeHref(`/checkout/${data.retryHoldId}`) as Href) : null
	);
</script>

<svelte:head>
	<title>{title} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page py-8">
	<p class="text-sm text-muted">{m.order_number({ id: order.orderId.slice(0, 8) })}</p>
	<!-- The status is said when it changes: the region is on the page from the first render. -->
	<div role="status" aria-live="polite" class="mt-2">
		<!-- A new status settles in (desktop pass B4): keyed, so the new title is a new element. -->
		{#key order.status}
			<h1 class="settle font-display text-4xl uppercase sm:text-5xl" data-status={order.status}>
				{title}
			</h1>
		{/key}
		<p class="mt-3 text-lg">{body}</p>
	</div>
	{#if pending}
		<div class="mt-4 h-1 w-full overflow-hidden bg-line" aria-hidden="true">
			<div class="h-full w-1/3 animate-pulse bg-action motion-reduce:animate-none"></div>
		</div>
	{/if}

	<!--
		From 1024 px (desktop pass B2) the tickets beside the total and the way back; the status
		above both, where it is read first. On a phone, one column as before.
	-->
	<div class="split mt-8">
		<section aria-labelledby="order-event" class="min-w-0 border-y-2 border-line-strong py-4">
			<h2 id="order-event" class="text-xl font-bold">
				{data.event?.name ?? m.orders_some_event()}
			</h2>
			{#if data.event}
				<p class="text-muted">
					{eventDate(data.event.startsAt, locale)} · {data.event.venue.name}, {data.event.venue
						.city}
				</p>
			{/if}
			<p class="mt-3 font-semibold">{order.seats.join(', ')}</p>
		</section>

		<div class="split-aside">
			{#if order.totalCents !== null && order.currency}
				<div class="border-t-2 border-line-strong pt-4">
					<PriceLines
						subtotalCents={order.subtotalCents ?? order.totalCents}
						discountCents={order.discountCents}
						totalCents={order.totalCents}
						currency={order.currency}
						referral={order.referral}
					/>
				</div>
			{/if}
			<div class="mt-8 flex flex-wrap gap-4">
				{#if retryHref}
					<Button href={retryHref} size="lg">{m.order_try_again()}</Button>
				{/if}
				<Button href={eventHref} variant={retryHref ? 'outline' : 'action'}
					>{data.event?.slug ? m.checkout_back() : m.orders_title()}</Button
				>
			</div>
		</div>
	</div>
</div>

<style>
	/* On the motion tokens, so none under reduced motion; the status is on screen first. */
	.settle {
		transition:
			opacity var(--duration-base) var(--ease-out),
			translate var(--duration-base) var(--ease-out);
		@starting-style {
			opacity: 0;
			translate: 0 0.5rem;
		}
	}
</style>
