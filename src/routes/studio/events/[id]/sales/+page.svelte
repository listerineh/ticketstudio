<script lang="ts">
	// How an event sells (A10, F6 slice d): what buyers paid, tickets sold and what was refunded,
	// then a row per block with its price, sold of capacity and value at that price. The foot adds
	// the blocks up, takes the discounts off and says what is left, so the table explains the
	// first number. The bar repeats what the words beside it say, so it is hidden from a screen
	// reader. Nothing here needs JavaScript: Refresh is a link that reads the page again.
	import type { Href } from '#lib/href.js';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ChartColumn } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const locale = $derived(getLocale());
	const link = (path: string) => resolve(localizeHref(path) as Href);
	const here = $derived(resolve((page.url.pathname + page.url.search) as Href));
	const count = (n: number) => new Intl.NumberFormat(locale).format(n);
	const cash = (cents: number) => money(cents, data.sales?.currency ?? 'USD', locale);
	const share = (b: { sold: number; capacity: number }) => (b.capacity ? b.sold / b.capacity : 0);
	const percent = (n: number) =>
		new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(n);
</script>

<svelte:head>
	<title>{m.sales_title()} · {data.event.name} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet refresh(label: string)}
	<!-- A full load: a link to the page already open would not read the numbers again. -->
	<Button href={here} variant="outline" data-sveltekit-reload>{label}</Button>
{/snippet}

<div class="page flex flex-col gap-8 pt-8 pb-16">
	<div class="flex flex-col items-start gap-4">
		<Button href={link(`/studio/events/${data.event.id}`)} variant="ghost">{m.sales_back()}</Button>
		<h1
			class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
		>
			{m.sales_title()}
		</h1>
		<p class="max-w-[60ch] text-lg break-words">{m.sales_lead({ event: data.event.name })}</p>
	</div>

	{#if data.sales === null}
		<div class="max-w-[39rem]">
			{#if data.missing === 'not_counted'}
				<EmptyState
					icon={ChartColumn}
					title={m.sales_not_counted_title()}
					body={m.sales_not_counted_body()}
				>
					{#snippet action()}{@render refresh(m.sales_refresh())}{/snippet}
				</EmptyState>
			{:else}
				<EmptyState title={m.sales_error_title()} body={m.studio_error_body()}>
					{#snippet action()}{@render refresh(m.studio_retry())}{/snippet}
				</EmptyState>
			{/if}
		</div>
	{:else}
		{@const { total, refunded, blocks, countedSince } = data.sales}
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
			{@render refresh(m.sales_refresh())}
			<p class="text-sm text-muted">{m.sales_read_at({ time: eventDate(data.readAt, locale) })}</p>
		</div>

		<dl
			class="grid max-w-[40rem] gap-x-6 gap-y-4 border-y-2 border-line-strong py-5 sm:grid-cols-[12rem_1fr]"
		>
			<dt class="font-semibold">{m.sales_revenue()}</dt>
			<dd class="numeric text-2xl font-bold" data-revenue>{cash(total.revenueCents)}</dd>
			<dt class="font-semibold">{m.sales_sold()}</dt>
			<dd class="numeric font-bold" data-sold>
				{m.sales_of({ sold: count(total.sold), capacity: count(total.capacity) })}
				<span class="font-normal text-muted">({percent(share(total))})</span>
			</dd>
			<dt class="font-semibold">{m.sales_refunded()}</dt>
			<dd class="numeric" data-refunded>
				{refunded.tickets === 0
					? m.sales_refunded_none()
					: m.sales_refunded_some({
							tickets: count(refunded.tickets),
							amount: cash(refunded.amountCents)
						})}
			</dd>
		</dl>

		<!-- On a narrow screen the table scrolls sideways, so the region takes the keyboard's focus
		     to scroll it (axe's scrollable-region-focusable); a labelled region is the WAI pattern. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="table-wrap" role="region" aria-labelledby="sales-caption" tabindex="0">
			<table class="table">
				<caption id="sales-caption" class="sr-only">{m.sales_caption()}</caption>
				<thead>
					<tr>
						<th scope="col">{m.sales_block()}</th>
						<th scope="col" class="num">{m.sales_price()}</th>
						<th scope="col" class="num">{m.sales_block_sold()}</th>
						<th scope="col" class="num">{m.sales_value()}</th>
					</tr>
				</thead>
				<tbody>
					{#each blocks as b (b.id)}
						<tr data-block={b.id}>
							<th scope="row">
								<span class="block font-bold">{b.name}</span>
								<span class="block text-sm text-muted"
									>{b.kind === 'standing' ? m.sales_standing() : m.sales_seated()}</span
								>
							</th>
							<td class="num">{cash(b.priceCents)}</td>
							<td class="num">
								{m.sales_of({ sold: count(b.sold), capacity: count(b.capacity) })}
								<span class="mt-1 ml-auto block h-1 w-16 bg-line sm:w-24" aria-hidden="true">
									<span class="block h-full bg-text" style:width="{share(b) * 100}%"></span>
								</span>
							</td>
							<td class="num">{cash(b.revenueCents)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					{#if total.discountCents > 0}
						<tr data-gross>
							<th scope="row" colspan="3">{m.sales_gross()}</th>
							<td class="num">{cash(total.grossCents)}</td>
						</tr>
						<tr data-discounts>
							<th scope="row" colspan="3">{m.sales_discounts()}</th>
							<td class="num">{cash(-total.discountCents)}</td>
						</tr>
					{/if}
					<tr data-total>
						<th scope="row" colspan="2">{m.sales_total()}</th>
						<td class="num"
							>{m.sales_of({ sold: count(total.sold), capacity: count(total.capacity) })}</td
						>
						<td class="num">{cash(total.revenueCents)}</td>
					</tr>
				</tfoot>
			</table>
		</div>

		<div class="flex max-w-[60ch] flex-col gap-2 text-sm text-muted">
			<p>{m.sales_note()}</p>
			{#if countedSince}
				<p>{m.sales_since({ date: eventDate(countedSince, locale) })}</p>
			{/if}
		</div>
	{/if}
</div>
