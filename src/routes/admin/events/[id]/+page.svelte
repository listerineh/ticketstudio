<script lang="ts">
	// An event's admin page (F6 slices b and c, A3 to A5): its facts, its business, its history from
	// the audit log (C24), Unpublish while it is on sale and Cancel while it can be. Unpublish is a
	// link to its own page, so it works without JavaScript; with JavaScript the dialog opens
	// instead, loaded on that click. Cancel is always a page. Once cancelled: why, and its refunds.
	import type { Component } from 'svelte';
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { ArrowLeft } from '@lucide/svelte';
	import type { EventStatus } from '#lib/api/schemas.js';
	import { Badge, type BadgeTone } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import { actionLabel } from '../../actions.js';
	import { auditHref } from '../../audit/filters.js';
	import RefundProgress from './RefundProgress.svelte';
	import { cancelPath } from './cancel/reason.js';
	import { unpublishPath } from './reason.js';

	let { data }: PageProps = $props();

	const link = (path: string) => resolve(localizeHref(path) as Href);
	const when = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(iso)
		);
	const STATUS: Record<EventStatus, { label: () => string; tone: BadgeTone }> = {
		draft: { label: m.studio_status_draft, tone: 'neutral' },
		published: { label: m.studio_status_published, tone: 'green' },
		cancelled: { label: m.studio_status_cancelled, tone: 'neutral' }
	};
	const ev = $derived(data.event);

	type DialogProps = { open?: boolean; id: string; name: string };
	let UnpublishDialog = $state<Component<DialogProps, object, 'open'> | null>(null);
	let open = $state(false);
	async function ask(e: MouseEvent) {
		// A modified click keeps the link's own behaviour (a new tab gets the page).
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		UnpublishDialog ??= (await import('./UnpublishDialog.svelte')).default;
		open = true;
	}
</script>

<svelte:head>
	<title>{ev.name} · {m.admin_nav_events()} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<a
		href={link('/admin/events')}
		class="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline"
	>
		<ArrowLeft size={18} aria-hidden="true" />{m.admin_event_back()}
	</a>
	<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
		<h1
			class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] break-words uppercase"
		>
			{ev.name}
		</h1>
		<Badge tone={STATUS[ev.status].tone}>{STATUS[ev.status].label()}</Badge>
	</div>
	{#if data.unpublished}
		<p role="status" class="mt-3 font-semibold">{m.admin_event_unpublished_done()}</p>
	{:else if data.cancelled && ev.cancellation}
		<p role="status" class="mt-3 font-semibold">{m.admin_event_cancelled_done()}</p>
	{/if}

	<div class="split mt-8">
		<section aria-labelledby="event-facts" class="flex min-w-0 flex-col gap-6">
			<h2 id="event-facts" class="sr-only">{m.admin_event_facts()}</h2>
			<dl class="grid gap-x-8 gap-y-4 border-y-2 border-line-strong py-4 sm:grid-cols-2">
				<div>
					<dt class="text-sm font-semibold tracking-wide text-muted uppercase">
						{m.admin_col_business()}
					</dt>
					<dd class="mt-1 font-bold">
						<a
							href={resolve(
								(localizeHref('/admin/events') +
									`?business=${encodeURIComponent(ev.businessId)}`) as Href
							)}
							class="underline underline-offset-4"
							aria-describedby="business-events">{ev.business ?? m.admin_business_unknown()}</a
						>
						<span id="business-events" class="sr-only">{m.admin_event_business_events()}</span>
					</dd>
				</div>
				<div>
					<dt class="text-sm font-semibold tracking-wide text-muted uppercase">
						{m.admin_col_date()}
					</dt>
					<dd class="mt-1">{when(ev.startsAt)}</dd>
				</div>
				<div>
					<dt class="text-sm font-semibold tracking-wide text-muted uppercase">
						{m.admin_event_venue()}
					</dt>
					<dd class="mt-1">
						{ev.venue ? `${ev.venue.name}, ${ev.venue.city}` : m.admin_event_venue_none()}
					</dd>
				</div>
				<div>
					<dt class="text-sm font-semibold tracking-wide text-muted uppercase">
						{m.admin_event_capacity()}
					</dt>
					<dd class="num mt-1">{ev.capacity}</dd>
				</div>
			</dl>
			{#if ev.cancellation}
				<section aria-labelledby="event-cancellation" class="flex flex-col gap-4">
					<div>
						<h2 id="event-cancellation" class="text-xl font-bold">
							{m.admin_event_cancellation()}
						</h2>
						<p class="text-sm text-muted">
							<time datetime={ev.cancellation.at}>{when(ev.cancellation.at)}</time>
						</p>
					</div>
					<p class="break-words whitespace-pre-line">{ev.cancellation.reason}</p>
					{#key ev.id}
						<RefundProgress id={ev.id} counts={data.refunds} recent={data.recent} />
					{/key}
				</section>
			{/if}
			{#if ev.status === 'published' || data.cancellable}
				<div class="flex flex-wrap gap-3">
					{#if ev.status === 'published'}
						<Button href={link(unpublishPath(ev.id))} onclick={ask}
							>{m.admin_event_unpublish()}</Button
						>
					{/if}
					{#if data.cancellable}
						<Button href={link(cancelPath(ev.id))} variant="outline"
							>{m.admin_event_cancel()}</Button
						>
					{/if}
					{#if ev.status === 'published'}
						<Button href={link(`/events/${ev.slug}`)} variant="ghost"
							>{m.admin_event_public()}</Button
						>
					{/if}
				</div>
			{/if}
		</section>

		<section aria-labelledby="event-history" class="split-aside flex min-w-0 flex-col gap-3">
			<h2 id="event-history" class="text-xl font-bold">{m.admin_event_history()}</h2>
			<p class="text-muted">{m.admin_event_history_lead()}</p>
			{#if data.history === null}
				<p role="alert" class="font-medium text-danger">{m.admin_event_history_error()}</p>
			{:else if data.history.length === 0}
				<p class="border-t-2 border-line-strong pt-4">{m.admin_event_history_empty()}</p>
			{:else}
				<ol class="border-t-2 border-line-strong">
					{#each data.history as h (h.id)}
						<li class="border-b border-line py-4" data-audit={h.id}>
							<p class="font-bold">{actionLabel(h.action)}</p>
							<p class="text-sm text-muted">
								<time datetime={h.at}>{when(h.at)}</time> · {m.admin_history_by({ email: h.actor })}
							</p>
							<p class="mt-2 break-words whitespace-pre-line">{h.reason}</p>
						</li>
					{/each}
				</ol>
				<a
					href={resolve(auditHref({ event: ev.id }) as Href)}
					class="inline-flex min-h-11 items-center self-start font-semibold underline underline-offset-4"
					>{m.admin_event_audit()}</a
				>
			{/if}
		</section>
	</div>
</div>

{#if UnpublishDialog}
	<UnpublishDialog bind:open id={ev.id} name={ev.name} />
{/if}
