<script lang="ts">
	// My tickets (S7): the buyer's running holds, then their orders, newest first. Each order
	// links to its page; "Older orders" is a plain link with ticketmesh's cursor, so the list
	// pages without JavaScript. Cancelled and other settled-without-tickets orders stay listed,
	// muted, so a declined card is never a mystery.
	import type { Href } from '#lib/href.js';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Ticket } from '@lucide/svelte';
	import { Badge, type BadgeTone } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Skeleton } from '#lib/components/skeleton/index.js';
	import type { OrderStatus } from '#lib/api/schemas.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import HeldRow from './HeldRow.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const locale = $derived(getLocale());
	const link = (path: string) => resolve(localizeHref(path) as Href);
	// Paging to older (or back to the newest) orders: the list shows it is loading. Navigation
	// hooks, not `navigating`: that grows a chunk every route shares (the picker's budget).
	let loading = $state(false);
	beforeNavigate(({ to }) => (loading = to?.route.id === page.route.id));
	afterNavigate(() => (loading = false));

	const STATUS: Record<OrderStatus, { label: () => string; tone: BadgeTone; settled: boolean }> = {
		paid: { label: m.orders_status_paid, tone: 'green', settled: false },
		pending: { label: m.orders_status_paying, tone: 'yellow', settled: false },
		awaiting_payment: { label: m.orders_status_paying, tone: 'yellow', settled: false },
		cancelled: { label: m.orders_status_cancelled, tone: 'neutral', settled: true },
		expired: { label: m.orders_status_expired, tone: 'neutral', settled: true },
		rejected: { label: m.orders_status_rejected, tone: 'neutral', settled: true },
		refunding: { label: m.orders_status_refunded, tone: 'neutral', settled: true },
		refunded: { label: m.orders_status_refunded, tone: 'neutral', settled: true }
	};
	/**
	 * What the row says of an order: its status, or that its event was cancelled (C25), and then
	 * what became of its money, beside the badge so that stays short.
	 */
	function statusOf(o: {
		status: OrderStatus;
		payable: boolean;
		calledOff: boolean;
		totalCents: number | null;
	}) {
		const own = { ...STATUS[o.status], money: '' };
		if (o.payable) return { ...own, label: m.orders_status_to_pay };
		if (!o.calledOff || own.tone === 'yellow') return own;
		const money =
			o.totalCents === 0
				? ''
				: o.status === 'refunded'
					? m.orders_status_refunded()
					: o.status === 'refunding' || o.status === 'paid'
						? m.orders_status_refunding()
						: '';
		return {
			label: m.orders_status_called_off,
			tone: own.settled ? own.tone : 'neutral',
			settled: true,
			money
		} as const;
	}
	const when = (e: { startsAt: string; venue: string; city: string } | null) =>
		e ? `${eventDate(e.startsAt, locale)} · ${e.venue}, ${e.city}` : '';
	const total = (cents: number | null, currency: string | null) =>
		cents !== null && currency ? money(cents, currency, locale) : '';
</script>

<svelte:head>
	<title>{m.orders_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.orders_title()}
	</h1>

	{#if data.holds.length}
		<section aria-labelledby="held" class="mt-6 max-w-[39rem]">
			<h2 id="held" class="sr-only">{m.orders_held()}</h2>
			<ul class="flex flex-col gap-3">
				{#each data.holds as h (h.holdId)}
					<li>
						<HeldRow
							event={h.event?.name ?? m.orders_some_event()}
							when={when(h.event)}
							lines={h.lines.join(', ')}
							total={total(h.totalCents, h.currency)}
							expiresAt={h.expiresAt}
							serverNow={data.serverNow}
							payHref={link(h.orderId ? `/orders/${h.orderId}` : `/checkout/${h.holdId}`)}
						/>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section aria-labelledby="orders" class="mt-8">
		<h2 id="orders" class="sr-only">{m.orders_title()}</h2>
		{#if loading}
			<Skeleton lines={6} label={m.orders_loading()} />
		{:else if data.orders === null}
			<!-- The empty and error states keep the narrow measure; only the table runs wide. -->
			<div class="max-w-[39rem]">
				<EmptyState title={m.orders_error_title()} body={m.orders_error_body()}>
					{#snippet action()}
						<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline">
							{m.orders_retry()}
						</Button>
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.orders.length === 0 && !data.older}
			<div class="max-w-[39rem]">
				<EmptyState icon={Ticket} title={m.orders_empty_title()} body={m.orders_empty_body()}>
					{#snippet action()}
						<Button href={link('/')}>{m.orders_empty_action()}</Button>
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			<!--
				From 1024 px a table (desktop pass B3 and B5): a column for each fact, so the orders read
				across; the event's name opens the order and the whole row is its target. Below, the
				cards. Both are in the HTML; CSS shows one.
			-->
			<div class="table-wrap hidden lg:block">
				<table class="table" aria-labelledby="orders">
					<thead>
						<tr>
							<th scope="col">{m.orders_col_date()}</th>
							<th scope="col">{m.orders_col_event()}</th>
							<th scope="col">{m.orders_col_venue()}</th>
							<th scope="col">{m.orders_col_tickets()}</th>
							<th scope="col">{m.orders_col_status()}</th>
							<th scope="col" class="num">{m.orders_col_total()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.orders as o (o.orderId)}
							{@const s = statusOf(o)}
							<tr class="relative {s.settled ? 'text-muted' : ''}" data-status={o.status}>
								<td class="whitespace-nowrap"
									>{o.event ? eventDate(o.event.startsAt, locale) : ''}</td
								>
								<th scope="row" class="font-bold {s.settled ? '' : 'text-text'}">
									<a
										href={link(`/orders/${o.orderId}`)}
										class="underline-offset-4 after:absolute after:inset-0 hover:underline"
										>{o.event?.name ?? m.orders_some_event()}</a
									>
								</th>
								<td>{o.event ? `${o.event.venue}, ${o.event.city}` : ''}</td>
								<td>{o.lines.join(', ')}</td>
								<td>
									<Badge tone={s.tone}>{s.label()}</Badge>
									{#if s.money}<p class="mt-1 text-sm">{s.money}</p>{/if}
								</td>
								<td class="num font-bold">{total(o.totalCents, o.currency)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<ul class="border-t-2 border-line-strong lg:hidden">
				{#each data.orders as o (o.orderId)}
					{@const s = statusOf(o)}
					<li
						class="relative flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line py-4 {s.settled
							? 'text-muted'
							: ''}"
						data-status={o.status}
					>
						<div class="min-w-0 flex-1">
							<h3 class="text-lg font-bold {s.settled ? '' : 'text-text'}">
								<!-- The whole row opens the order; the name is the link's text. -->
								<a
									href={link(`/orders/${o.orderId}`)}
									class="underline-offset-4 after:absolute after:inset-0 hover:underline"
									>{o.event?.name ?? m.orders_some_event()}</a
								>
							</h3>
							{#if o.event}<p class="text-sm">{when(o.event)}</p>{/if}
							<p class="mt-1 font-semibold">{o.lines.join(', ')}</p>
						</div>
						<div class="flex flex-col items-end gap-2">
							<Badge tone={s.tone}>{s.label()}</Badge>
							{#if s.money}<p class="text-sm">{s.money}</p>{/if}
							<p class="numeric font-bold">{total(o.totalCents, o.currency)}</p>
						</div>
					</li>
				{/each}
			</ul>
			{#if data.nextCursor || data.older}
				<nav aria-label={m.orders_title()} class="mt-6 flex flex-wrap gap-4">
					{#if data.older}
						<Button href={link('/orders')} variant="ghost">{m.orders_newest()}</Button>
					{/if}
					{#if data.nextCursor}
						<Button
							href={resolve(
								(localizeHref('/orders') + `?cursor=${encodeURIComponent(data.nextCursor)}`) as Href
							)}
							variant="outline">{m.orders_older()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
