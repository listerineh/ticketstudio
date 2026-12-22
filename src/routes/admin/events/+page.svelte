<script lang="ts">
	// Events (F6 slice b, A3): every event of every business, by its date, latest first (C21).
	// The filters live in the URL: the status is a row of links and the name a GET form, so both
	// work without JavaScript. A table from 1024 px, cards below it (decision 10). Each row opens
	// the event's admin page (b5).
	import type { Href } from '#lib/href.js';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { CalendarX } from '@lucide/svelte';
	import type { EventStatus } from '#lib/api/schemas.js';
	import { Badge, type BadgeTone } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import { auditHref } from '../audit/filters.js';
	import { QUERY_MAX, listHref } from './filters.js';

	let { data }: PageProps = $props();

	const link = (path: string) => resolve(localizeHref(path) as Href);
	const date = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(iso)
		);
	const STATUS: Record<EventStatus, { label: () => string; tone: BadgeTone }> = {
		draft: { label: m.studio_status_draft, tone: 'neutral' },
		published: { label: m.studio_status_published, tone: 'green' },
		cancelled: { label: m.studio_status_cancelled, tone: 'neutral' }
	};
	const options = $derived<{ value: EventStatus | ''; label: string }[]>([
		{ value: '', label: m.admin_events_status_all() },
		...(['published', 'draft', 'cancelled'] as const).map((s) => ({
			value: s,
			label: STATUS[s].label()
		}))
	]);
	const filtered = $derived(
		Boolean(data.filters.status || data.filters.q || data.filters.business)
	);
	const business = (name: string | null) => name ?? m.admin_business_unknown();

	let loading = $state(false);
	beforeNavigate(({ to }) => (loading = to?.route.id === page.route.id));
	afterNavigate(() => (loading = false));
</script>

<svelte:head>
	<title>{m.admin_nav_events()} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.admin_nav_events()}
	</h1>
	<p class="mt-1 text-lg text-muted">{m.admin_events_lead()}</p>

	<!-- The design system's segmented links (`.seg`, as the language switch): the current one filled. -->
	<nav aria-label={m.admin_events_status()} class="mt-8">
		<ul class="seg flex-wrap">
			{#each options as o (o.value)}
				<li>
					<a
						href={resolve(listHref({ ...data.filters, status: o.value }) as Href)}
						aria-current={o.value === data.filters.status ? 'page' : undefined}>{o.label}</a
					>
				</li>
			{/each}
		</ul>
	</nav>
	<form
		method="GET"
		action={link('/admin/events')}
		role="search"
		aria-label={m.admin_nav_events()}
		class="mt-4 grid max-w-[44rem] gap-4 md:grid-cols-[1fr_auto] md:items-end"
	>
		<Field label={m.admin_events_search()} hint={m.admin_events_search_hint()}>
			{#snippet children(control)}
				<TextInput
					{control}
					name="q"
					type="search"
					maxlength={QUERY_MAX}
					autocomplete="off"
					value={data.filters.q}
				/>
			{/snippet}
		</Field>
		{#if data.filters.status}
			<input type="hidden" name="status" value={data.filters.status} />
		{/if}
		{#if data.filters.business}
			<input type="hidden" name="business" value={data.filters.business} />
		{/if}
		<div class="flex gap-2 md:pb-[1.625rem]">
			<Button type="submit" variant="outline" {loading}>{m.admin_events_apply()}</Button>
			{#if filtered}
				<Button href={link('/admin/events')} variant="ghost">{m.admin_events_clear()}</Button>
			{/if}
		</div>
	</form>
	{#if data.filters.business}
		<p class="mt-4 font-medium">
			{m.admin_events_business_filter()}
			<a
				href={resolve(auditHref({ business: data.filters.business }) as Href)}
				class="inline-flex min-h-11 items-center underline underline-offset-4"
				>{m.admin_events_business_audit()}</a
			>
		</p>
	{/if}

	<section aria-labelledby="events" class="mt-8 flex min-w-0 flex-col gap-4" aria-busy={loading}>
		<h2 id="events" class="sr-only">{m.admin_nav_events()}</h2>
		{#if data.events === null}
			<div class="max-w-[39rem]">
				<EmptyState title={m.admin_events_error_title()} body={m.studio_error_body()}>
					{#snippet action()}
						<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline"
							>{m.studio_retry()}</Button
						>
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.events.length === 0 && !data.more}
			<div class="max-w-[39rem]">
				{#if filtered}
					<EmptyState
						icon={CalendarX}
						title={m.admin_events_none_title()}
						body={m.admin_events_none_body()}
					>
						{#snippet action()}
							<Button href={link('/admin/events')} variant="outline"
								>{m.admin_events_clear()}</Button
							>
						{/snippet}
					</EmptyState>
				{:else}
					<EmptyState
						icon={CalendarX}
						title={m.admin_events_empty_title()}
						body={m.admin_events_empty_body()}
					/>
				{/if}
			</div>
		{:else}
			<div class="table-wrap hidden lg:block">
				<table class="table" aria-labelledby="events">
					<thead>
						<tr>
							<th scope="col">{m.admin_col_event()}</th>
							<th scope="col">{m.admin_col_business()}</th>
							<th scope="col">{m.admin_col_date()}</th>
							<th scope="col">{m.admin_col_status()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.events as e (e.id)}
							<tr data-event={e.id}>
								<th scope="row" class="font-bold">
									<a class="underline-offset-4 hover:underline" href={link(`/admin/events/${e.id}`)}
										>{e.name}</a
									>
								</th>
								<td class={e.business ? '' : 'text-muted'}>{business(e.business)}</td>
								<td class="whitespace-nowrap">{date(e.startsAt)}</td>
								<td><Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label()}</Badge></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<ul class="border-t-2 border-line-strong lg:hidden" aria-labelledby="events">
				{#each data.events as e (e.id)}
					<li data-event={e.id} class="flex flex-col gap-1 border-b border-line py-4">
						<h3 class="text-lg font-bold">
							<a class="underline-offset-4 hover:underline" href={link(`/admin/events/${e.id}`)}
								>{e.name}</a
							>
						</h3>
						<p class="text-sm text-muted">
							{m.admin_row_business({ business: business(e.business) })} · {date(e.startsAt)}
						</p>
						<div><Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label()}</Badge></div>
					</li>
				{/each}
			</ul>
			{#if data.nextCursor || data.more}
				<nav aria-label={m.admin_nav_events()} class="mt-2 flex flex-wrap gap-4">
					{#if data.more}
						<Button href={resolve(listHref(data.filters) as Href)} variant="ghost"
							>{m.admin_first()}</Button
						>
					{/if}
					{#if data.nextCursor}
						<Button
							href={resolve(listHref(data.filters, data.nextCursor) as Href)}
							variant="outline"
							{loading}>{m.admin_more()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
