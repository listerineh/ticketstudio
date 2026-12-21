<script lang="ts">
	// The Studio's list (T2): my business's events, newest first, drafts included. Each row says
	// its status in a badge whose text and shape differ (outlined draft, filled on sale), never
	// by colour alone, and its tickets left; a draft is not on sale yet. Each row opens the
	// event's page in the Studio (F3 slice e), where a draft resumes. "Show more" is a plain
	// link with catalog's cursor, so the list pages without JavaScript.
	import type { Href } from '#lib/href.js';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { CalendarPlus } from '@lucide/svelte';
	import { Badge, type BadgeTone } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Skeleton } from '#lib/components/skeleton/index.js';
	import type { EventStatus } from '#lib/api/schemas.js';
	import { eventDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const locale = $derived(getLocale());
	const link = (path: string) => resolve(localizeHref(path) as Href);
	// Paging shows that it is loading; navigation hooks keep the shared chunk small (as My tickets).
	let loading = $state(false);
	beforeNavigate(({ to }) => (loading = to?.route.id === page.route.id));
	afterNavigate(() => (loading = false));

	const STATUS: Record<EventStatus, { label: () => string; tone: BadgeTone }> = {
		draft: { label: m.studio_status_draft, tone: 'neutral' },
		published: { label: m.studio_status_published, tone: 'green' },
		cancelled: { label: m.studio_status_cancelled, tone: 'neutral' }
	};
	const count = (n: number) => new Intl.NumberFormat(locale).format(n);
</script>

<svelte:head>
	<title>{m.nav_studio()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div>
			<h1
				class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
			>
				{m.nav_studio()}
			</h1>
			<p class="mt-1 text-lg text-muted">{m.studio_events()}</p>
		</div>
		<div class="flex flex-wrap gap-3">
			{#if data.events?.length || data.more}
				<Button href={link('/studio/events/new')}>{m.studio_create()}</Button>
			{/if}
		</div>
	</div>

	<section aria-labelledby="events" class="mt-8">
		<h2 id="events" class="sr-only">{m.studio_events()}</h2>
		{#if loading}
			<Skeleton lines={6} label={m.studio_loading()} />
		{:else if data.events === null}
			<div class="max-w-[39rem]">
				<EmptyState title={m.studio_error_title()} body={m.studio_error_body()}>
					{#snippet action()}
						<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline">
							{m.studio_retry()}
						</Button>
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.events.length === 0 && !data.more}
			<div class="max-w-[39rem]">
				<EmptyState icon={CalendarPlus} title={m.studio_empty_title()} body={m.studio_empty_body()}>
					{#snippet action()}
						<Button href={link('/studio/events/new')}>{m.studio_create()}</Button>
					{/snippet}
				</EmptyState>
			</div>
		{:else}
			<!--
				From 1024 px a table (desktop pass C1): the events read across, the name opens the event's
				Studio page and the whole row is its target. Below, the cards. Both are in the HTML; CSS
				shows one, as on My tickets.
			-->
			<div class="table-wrap hidden lg:block">
				<table class="table" aria-labelledby="events">
					<thead>
						<tr>
							<th scope="col">{m.studio_col_date()}</th>
							<th scope="col">{m.studio_col_event()}</th>
							<th scope="col">{m.studio_col_venue()}</th>
							<th scope="col">{m.studio_col_left()}</th>
							<th scope="col">{m.studio_col_status()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.events as e (e.id)}
							{@const s = STATUS[e.status]}
							<tr class="relative" data-status={e.status}>
								<td class="whitespace-nowrap">{eventDate(e.startsAt, locale)}</td>
								<th scope="row" class="font-bold">
									<a
										href={link(`/studio/events/${e.id}`)}
										data-sveltekit-preload-data="off"
										class="underline-offset-4 after:absolute after:inset-0 hover:underline"
										>{e.name}</a
									>
								</th>
								<td>{e.venue ? `${e.venue}, ${e.city}` : ''}</td>
								<td class="whitespace-nowrap">
									{#if e.status === 'draft'}
										<span class="text-sm text-muted">{m.studio_not_on_sale()}</span>
									{:else if e.left === null}
										<span aria-hidden="true">—</span><span class="sr-only"
											>{m.studio_left_unknown()}</span
										>
									{:else}
										<span class="numeric font-bold"
											>{m.studio_left({ left: count(e.left), capacity: count(e.capacity) })}</span
										>
										<!-- What is sold, at a glance; the words above say it for everyone. -->
										<span class="mt-1.5 block h-1 w-32 bg-line" aria-hidden="true">
											<span
												class="block h-full bg-text"
												style:width="{e.capacity ? ((e.capacity - e.left) / e.capacity) * 100 : 0}%"
											></span>
										</span>
									{/if}
								</td>
								<td><Badge tone={s.tone}>{s.label()}</Badge></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<ul class="border-t-2 border-line-strong lg:hidden">
				{#each data.events as e (e.id)}
					{@const s = STATUS[e.status]}
					<li
						class="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line py-4"
						data-status={e.status}
					>
						<div class="min-w-0 flex-1">
							<p class="text-sm font-semibold">{eventDate(e.startsAt, locale)}</p>
							<h3 class="text-lg font-bold">
								<!-- Each event opens its page in the Studio; a draft resumes where it was left (d4). -->
								<a
									href={link(`/studio/events/${e.id}`)}
									data-sveltekit-preload-data="off"
									class="underline-offset-4 hover:underline">{e.name}</a
								>
							</h3>
							{#if e.venue}<p class="text-sm text-muted">{e.venue}, {e.city}</p>{/if}
						</div>
						<div class="flex flex-col items-end gap-2 text-right">
							<Badge tone={s.tone}>{s.label()}</Badge>
							{#if e.status === 'draft'}
								<p class="text-sm text-muted">{m.studio_not_on_sale()}</p>
							{:else if e.left === null}
								<p class="numeric font-bold">
									<span aria-hidden="true">—</span><span class="sr-only"
										>{m.studio_left_unknown()}</span
									>
								</p>
							{:else}
								<p class="numeric font-bold">
									{m.studio_left({ left: count(e.left), capacity: count(e.capacity) })}
								</p>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
			{#if data.nextCursor || data.more}
				<nav aria-label={m.studio_events()} class="mt-6 flex flex-wrap gap-4">
					{#if data.more}
						<Button href={link('/studio')} variant="ghost">{m.studio_newest()}</Button>
					{/if}
					{#if data.nextCursor}
						<Button
							href={resolve(
								(localizeHref('/studio') + `?cursor=${encodeURIComponent(data.nextCursor)}`) as Href
							)}
							variant="outline">{m.studio_more()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
