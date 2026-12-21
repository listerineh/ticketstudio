<script lang="ts">
	// The venue library (T3): the business's venues, the last changed first, each a link to its
	// editor. "Show more" is a plain link with catalog's cursor, so it pages without JavaScript.
	import type { Href } from '#lib/href.js';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Building2 } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const link = (path: string) => resolve(localizeHref(path) as Href);
	const date = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(new Date(iso));
</script>

<svelte:head>
	<title>{m.venues_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div>
			<h1
				class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
			>
				{m.venues_title()}
			</h1>
			<p class="mt-1 text-lg text-muted">{m.venues_lead()}</p>
		</div>
		{#if data.venues?.length || data.more}
			<Button href={link('/studio/venues/new')}>{m.venues_add()}</Button>
		{/if}
	</div>

	<section aria-labelledby="venues" class="mt-8">
		<h2 id="venues" class="sr-only">{m.venues_title()}</h2>
		{#if data.venues === null}
			<div class="max-w-[39rem]">
				<EmptyState title={m.venues_error_title()} body={m.studio_error_body()}>
					{#snippet action()}
						<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline">
							{m.studio_retry()}
						</Button>
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.venues.length === 0 && !data.more}
			<div class="max-w-[39rem]">
				<EmptyState icon={Building2} title={m.venues_empty_title()} body={m.venues_empty_body()}>
					{#snippet action()}
						<Button href={link('/studio/venues/new')}>{m.venues_add()}</Button>
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			<!--
				From 1024 px a table (desktop pass C1), as the events: the name opens the venue's editor
				and the whole row is its target; a venue with no pin links to its location above that.
			-->
			<div class="table-wrap hidden lg:block">
				<table class="table" aria-labelledby="venues">
					<thead>
						<tr>
							<th scope="col">{m.venues_col_name()}</th>
							<th scope="col">{m.venues_col_city()}</th>
							<th scope="col" class="num">{m.venues_col_layouts()}</th>
							<th scope="col">{m.venues_col_updated()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.venues as v (v.id)}
							<tr class="relative" data-venue={v.id}>
								<th scope="row" class="font-bold">
									<a
										href={link(`/studio/venues/${v.id}`)}
										class="underline-offset-4 after:absolute after:inset-0 hover:underline"
										>{v.name}</a
									>
								</th>
								<td>
									{v.city}
									{#if !v.located}
										<a
											href={link(`/studio/venues/${v.id}#location`)}
											class="relative z-10 block text-sm font-semibold underline underline-offset-4"
											>{m.venues_row_no_location()}</a
										>
									{/if}
								</td>
								<td class="num">{v.layouts}</td>
								<td class="whitespace-nowrap">{date(v.updatedAt)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<ul class="border-t-2 border-line-strong lg:hidden" aria-labelledby="venues">
				{#each data.venues as v (v.id)}
					<li
						data-venue={v.id}
						class="flex flex-wrap items-start gap-x-4 gap-y-1 border-b border-line py-4"
					>
						<div class="min-w-0 flex-1">
							<h3 class="text-lg font-bold">
								<a href={link(`/studio/venues/${v.id}`)} class="underline-offset-4 hover:underline"
									>{v.name}</a
								>
							</h3>
							<p class="text-sm text-muted">{v.city}</p>
							{#if !v.located}
								<a
									href={link(`/studio/venues/${v.id}#location`)}
									class="text-sm font-semibold underline underline-offset-4"
									>{m.venues_row_no_location()}</a
								>
							{/if}
						</div>
						<div class="text-right text-sm">
							<p class="font-semibold">{m.venues_row_layouts({ count: v.layouts })}</p>
							<p class="text-muted">{m.venues_row_updated({ date: date(v.updatedAt) })}</p>
						</div>
					</li>
				{/each}
			</ul>
			{#if data.nextCursor || data.more}
				<nav aria-label={m.venues_title()} class="mt-6 flex flex-wrap gap-4">
					{#if data.more}
						<Button href={link('/studio/venues')} variant="ghost">{m.venues_first()}</Button>
					{/if}
					{#if data.nextCursor}
						<Button
							href={resolve(
								(localizeHref('/studio/venues') +
									`?cursor=${encodeURIComponent(data.nextCursor)}`) as Href
							)}
							variant="outline">{m.venues_more()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
