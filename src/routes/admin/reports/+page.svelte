<script lang="ts">
	// Reports (F6 slice d, A8): revenue by day or by business over a range of days. The ranges and
	// the two views are links, the dates a plain GET form and the CSV a download, so all of it
	// works without JavaScript. Each row has a bar for its size beside the others; the amount says
	// it in words, so the bar is hidden from a screen reader. A row that gave back more than it
	// took in is below zero, by its sign first and its colour second. A total per currency.
	import type { Href } from '#lib/href.js';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ChartColumn } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import { DAYS_MAX, csvHref, reportHref } from './range.js';

	let { data }: PageProps = $props();

	const q = $derived(data.query);
	const count = (n: number) => new Intl.NumberFormat(getLocale()).format(n);
	const date = (day: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
			new Date(day)
		);
	const cash = (cents: number, currency: string) => money(cents, currency, getLocale());
	const orders = (r: { orders: number; tickets: number }) =>
		m.reports_orders({ orders: count(r.orders), tickets: count(r.tickets) });
	const largest = (rows: { revenueCents: number }[]) =>
		Math.max(1, ...rows.map((r) => Math.abs(r.revenueCents)));

	const views = $derived([
		{ by: 'day' as const, label: m.reports_by_day() },
		{ by: 'business' as const, label: m.reports_by_business() }
	]);
	const problem = $derived(
		data.problem === 'date'
			? m.reports_range_date()
			: data.problem === 'order'
				? m.reports_range_order()
				: data.problem === 'long'
					? m.reports_range_long({ days: count(DAYS_MAX) })
					: undefined
	);

	let loading = $state(false);
	beforeNavigate(({ to }) => (loading = to?.route.id === page.route.id));
	afterNavigate(() => (loading = false));
</script>

<svelte:head>
	<title>{m.admin_nav_reports()} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.admin_nav_reports()}
	</h1>
	<p class="mt-1 max-w-[60ch] text-lg text-muted">{m.reports_lead()}</p>

	<div class="mt-8 flex flex-wrap gap-x-6 gap-y-4">
		<nav aria-label={m.reports_view()}>
			<ul class="seg flex-wrap">
				{#each views as v (v.by)}
					<li>
						<a
							href={resolve(reportHref({ ...q, by: v.by }) as Href)}
							aria-current={v.by === q.by ? 'page' : undefined}>{v.label}</a
						>
					</li>
				{/each}
			</ul>
		</nav>
		<nav aria-label={m.reports_range()}>
			<ul class="seg flex-wrap">
				{#each data.presets as p (p.days)}
					<li>
						<a
							href={resolve(reportHref({ from: p.from, to: p.to, by: q.by }) as Href)}
							aria-current={p.from === q.from && p.to === q.to ? 'page' : undefined}
							>{m.reports_last_days({ days: p.days })}</a
						>
					</li>
				{/each}
			</ul>
		</nav>
	</div>
	<form
		method="GET"
		action={resolve(localizeHref('/admin/reports') as Href)}
		aria-label={m.reports_range()}
		class="mt-4 max-w-[44rem]"
	>
		<div class="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
			<Field label={m.reports_from()} error={problem}>
				{#snippet children(control)}
					<TextInput {control} name="from" type="date" value={q.from} />
				{/snippet}
			</Field>
			<Field label={m.reports_to()}>
				{#snippet children(control)}
					<TextInput {control} name="to" type="date" value={q.to} />
				{/snippet}
			</Field>
			<input type="hidden" name="by" value={q.by} />
			<div class="sm:pt-[1.625rem]">
				<Button type="submit" variant="outline" {loading}>{m.reports_show()}</Button>
			</div>
		</div>
	</form>

	<section aria-labelledby="revenue" class="mt-10 flex min-w-0 flex-col gap-6" aria-busy={loading}>
		<h2 id="revenue" class="sr-only">{m.reports_revenue()}</h2>
		{#if data.report}
			{#each data.report.currencies as c (c.currency)}
				{@const top = largest(c.rows)}
				<div class="flex flex-col gap-6" data-currency={c.currency}>
					<div class="flex flex-wrap items-end justify-between gap-4">
						<div>
							<p class="font-semibold">{m.reports_revenue()} ({c.currency})</p>
							<p class="numeric text-4xl font-bold" data-revenue>
								{cash(c.total.revenueCents, c.currency)}
							</p>
							<p class="mt-1 text-muted">{date(q.from)} – {date(q.to)}. {orders(c.total)}</p>
						</div>
						<Button href={resolve(csvHref(q) as Href)} variant="outline" download
							>{m.reports_csv()}</Button
						>
					</div>
					<!-- A long amount may scroll the table sideways on a phone: the labelled region takes
					     the keyboard's focus to scroll it (axe's scrollable-region-focusable). -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div class="table-wrap" role="region" aria-labelledby="rows-{c.currency}" tabindex="0">
						<table class="table">
							<caption id="rows-{c.currency}" class="sr-only">
								{q.by === 'day' ? m.reports_by_day() : m.reports_by_business()} ({c.currency})
							</caption>
							<thead>
								<tr>
									<th scope="col">{q.by === 'day' ? m.reports_day() : m.admin_col_business()}</th>
									<th scope="col" class="num">{m.reports_paid()}</th>
									<th scope="col" class="num">{m.reports_refunded()}</th>
									<th scope="col" class="num">{m.reports_revenue()}</th>
								</tr>
							</thead>
							<tbody>
								{#each c.rows as r (r.day ?? r.businessId)}
									<tr data-row={r.day ?? r.businessId ?? 'unknown'}>
										<th scope="row">
											<span class="block font-bold break-words">
												{#if r.day}
													{date(r.day)}
												{:else if r.businessId}
													<a
														class="underline underline-offset-4"
														href={resolve(
															localizeHref(`/admin/events?business=${r.businessId}`) as Href
														)}>{r.business ?? m.admin_business_unknown()}</a
													>
												{:else}
													{m.admin_business_unknown()}
												{/if}
											</span>
											<span class="block text-sm text-muted">{orders(r)}</span>
										</th>
										<td class="num">{cash(r.paidCents, c.currency)}</td>
										<td class="num">{cash(r.refundedCents, c.currency)}</td>
										<td class="num">
											<span class="font-bold">{cash(r.revenueCents, c.currency)}</span>
											<span
												class="mt-1.5 ml-auto flex h-2 w-14 justify-end sm:w-40 lg:w-72"
												aria-hidden="true"
											>
												<span
													class="block h-full {r.revenueCents < 0 ? 'bg-danger' : 'bg-text'}"
													style:width="{(Math.abs(r.revenueCents) / top) * 100}%"
												></span>
											</span>
										</td>
									</tr>
								{/each}
							</tbody>
							<tfoot>
								<tr data-total>
									<th scope="row">{m.reports_total()}</th>
									<td class="num">{cash(c.total.paidCents, c.currency)}</td>
									<td class="num">{cash(c.total.refundedCents, c.currency)}</td>
									<td class="num">{cash(c.total.revenueCents, c.currency)}</td>
								</tr>
							</tfoot>
						</table>
					</div>
				</div>
			{:else}
				<div class="max-w-[39rem]">
					<EmptyState
						icon={ChartColumn}
						title={m.reports_empty_title()}
						body={m.reports_empty_body()}
					/>
				</div>
			{/each}
			<div class="flex max-w-[60ch] flex-col gap-2 text-sm text-muted">
				<p>{m.reports_note()}</p>
				{#if data.report.countedSince}
					<p>{m.sales_since({ date: eventDate(data.report.countedSince, getLocale()) })}</p>
				{/if}
			</div>
		{:else if !data.problem}
			<div class="max-w-[39rem]">
				<EmptyState title={m.reports_error_title()} body={m.studio_error_body()}>
					{#snippet action()}
						<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline"
							>{m.studio_retry()}</Button
						>
					{/snippet}
				</EmptyState>
			</div>
		{/if}
	</section>
</div>
