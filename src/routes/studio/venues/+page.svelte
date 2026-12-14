<script lang="ts">
	// The venue library (T3): the business's venues, the last changed first, each a link to its
	// editor. "Show more" is a plain link with catalog's cursor, so it pages without JavaScript.
	import type { Path } from '$app/types';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Building2 } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const link = (path: string) => resolve(localizeHref(path) as Path);
	const date = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(new Date(iso));
</script>

<svelte:head>
	<title>{m.venues_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6">
	<Button href={link('/studio')} variant="ghost">{m.studio_back()}</Button>
	<div class="mt-4 flex flex-wrap items-end justify-between gap-4">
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
			<EmptyState title={m.venues_error_title()} body={m.studio_error_body()}>
				{#snippet action()}
					<Button href={resolve((page.url.pathname + page.url.search) as Path)} variant="outline">
						{m.studio_retry()}
					</Button>
				{/snippet}
			</EmptyState>
		{:else if data.venues.length === 0 && !data.more}
			<EmptyState icon={Building2} title={m.venues_empty_title()} body={m.venues_empty_body()}>
				{#snippet action()}
					<Button href={link('/studio/venues/new')}>{m.venues_add()}</Button>
				{/snippet}
			</EmptyState>
		{:else}
			<ul class="border-t-2 border-line-strong" aria-labelledby="venues">
				{#each data.venues as v (v.id)}
					<li class="flex flex-wrap items-start gap-x-4 gap-y-1 border-b border-line py-4">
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
									`?cursor=${encodeURIComponent(data.nextCursor)}`) as Path
							)}
							variant="outline">{m.venues_more()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
