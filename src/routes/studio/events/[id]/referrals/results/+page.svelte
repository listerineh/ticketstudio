<script lang="ts">
	// Results per referral code (F5 slice d, decision 5): a plain table, every code of the event,
	// the newest first, with its visits, paid orders, tickets and the discount given, and a total
	// row. Numbers are right-aligned in tabular figures, money in the event's currency, and a code
	// that is off says so in words. Nothing here needs JavaScript. The note under the title says
	// the counts trail a payment by a few seconds and how link previews count (decision 4).
	import type { Href } from '#lib/href.js';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ChartColumn } from '@lucide/svelte';
	import { Badge } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const locale = $derived(getLocale());
	const link = (path: string) => resolve(localizeHref(path) as Href);
	const codes = $derived(`/studio/events/${data.event.id}/referrals`);
	const count = (n: number) => new Intl.NumberFormat(locale).format(n);
	const cash = (cents: number) =>
		money(cents, data.results?.currency ?? data.event.currency, locale);
</script>

<svelte:head>
	<title>{m.results_title()} · {data.event.name} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- The table at the column's width (desktop pass C3); the words above keep their measure. -->
<div class="page flex flex-col gap-8 pt-8 pb-16">
	<div class="flex flex-col items-start gap-4">
		<Button href={link(codes)} variant="ghost">{m.results_back()}</Button>
		<h1
			class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
		>
			{m.results_title()}
		</h1>
		<p class="max-w-[60ch] text-lg">{m.results_lead({ event: data.event.name })}</p>
		<p class="max-w-[60ch] text-sm text-muted">{m.results_note()}</p>
	</div>

	{#if data.results === null}
		<div class="max-w-[39rem]">
			<EmptyState title={m.results_error_title()} body={m.studio_error_body()}>
				{#snippet action()}
					<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline">
						{m.studio_retry()}
					</Button>
				{/snippet}
			</EmptyState>
		</div>
	{:else if data.results.items.length === 0}
		<div class="max-w-[39rem]">
			<EmptyState icon={ChartColumn} title={m.results_empty_title()} body={m.results_empty_body()}>
				{#snippet action()}
					<Button href={link(codes)} variant="outline">{m.results_empty_action()}</Button>
				{/snippet}
			</EmptyState>
		</div>
	{:else}
		<!-- On a narrow screen the table scrolls sideways, so the region takes the keyboard's focus
		     to scroll it (axe's scrollable-region-focusable); a labelled region is the WAI pattern. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="table-wrap" role="region" aria-labelledby="results-caption" tabindex="0">
			<table class="table">
				<caption id="results-caption" class="sr-only">{m.results_caption()}</caption>
				<thead>
					<tr>
						<th scope="col">{m.results_code()}</th>
						<th scope="col" class="num">{m.results_visits()}</th>
						<th scope="col" class="num">{m.results_orders()}</th>
						<th scope="col" class="num">{m.results_tickets()}</th>
						<th scope="col" class="num">{m.results_discount()}</th>
					</tr>
				</thead>
				<tbody>
					{#each data.results.items as r (r.code)}
						<tr data-code={r.code}>
							<th scope="row">
								<span class="block font-bold">{r.label}</span>
								<span class="flex flex-wrap items-center gap-2">
									<span class="font-mono text-sm">{r.code}</span>
									{#if !r.active}<Badge>{m.referrals_off()}</Badge>{/if}
								</span>
							</th>
							<td class="num">{count(r.visits)}</td>
							<td class="num">{count(r.paidOrders)}</td>
							<td class="num">{count(r.tickets)}</td>
							<td class="num">{cash(r.discountCents)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr data-total>
						<th scope="row">{m.results_total()}</th>
						<td class="num">{count(data.results.total.visits)}</td>
						<td class="num">{count(data.results.total.paidOrders)}</td>
						<td class="num">{count(data.results.total.tickets)}</td>
						<td class="num">{cash(data.results.total.discountCents)}</td>
					</tr>
				</tfoot>
			</table>
		</div>
	{/if}
</div>
