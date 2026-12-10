<script lang="ts">
	// The Studio's list (T2): my business's events, newest first, drafts included. Each row says
	// its status in a badge whose text and shape differ (outlined draft, filled on sale), never
	// by colour alone, and its tickets left; a draft is not on sale yet. "Show more" is a plain
	// link with catalog's cursor, so the list pages without JavaScript.
	import type { Path } from '$app/types';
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
	const link = (path: string) => resolve(localizeHref(path) as Path);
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

<div class="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6">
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
			<Button href={link('/studio/venues')} variant="outline">{m.studio_venues_link()}</Button>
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
			<EmptyState title={m.studio_error_title()} body={m.studio_error_body()}>
				{#snippet action()}
					<Button href={resolve((page.url.pathname + page.url.search) as Path)} variant="outline">
						{m.studio_retry()}
					</Button>
				{/snippet}
			</EmptyState>
		{:else if data.events.length === 0 && !data.more}
			<EmptyState icon={CalendarPlus} title={m.studio_empty_title()} body={m.studio_empty_body()}>
				{#snippet action()}
					<Button href={link('/studio/events/new')}>{m.studio_create()}</Button>
				{/snippet}
			</EmptyState>
		{:else}
			<ul class="border-t-2 border-line-strong">
				{#each data.events as e (e.id)}
					{@const s = STATUS[e.status]}
					<li
						class="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line py-4"
						data-status={e.status}
					>
						<div class="min-w-0 flex-1">
							<p class="text-sm font-semibold">{eventDate(e.startsAt, locale)}</p>
							<h3 class="text-lg font-bold">
								{#if e.status === 'published'}
									<a href={link(`/events/${e.slug}`)} class="underline-offset-4 hover:underline"
										>{e.name}</a
									>
								{:else if e.status === 'draft'}
									<!-- A draft opens where it was left: its first unfinished step (d4). -->
									<a
										href={link(`/studio/events/${e.id}`)}
										data-sveltekit-preload-data="off"
										class="underline-offset-4 hover:underline">{e.name}</a
									>
								{:else}{e.name}{/if}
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
								(localizeHref('/studio') + `?cursor=${encodeURIComponent(data.nextCursor)}`) as Path
							)}
							variant="outline">{m.studio_more()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
