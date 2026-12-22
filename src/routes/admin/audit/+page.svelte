<script lang="ts">
	// The audit log (F6 slices b and d, A7): what admins did, newest first (C24), as one of three
	// lists (events, businesses, retries), each kept by its own service. Its filters come from
	// links (an event's page, a business's name) and live in the URL, so all of it works without
	// JavaScript. A table from 1024 px, cards below it (decision 10).
	import type { Href } from '#lib/href.js';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import { actionLabel } from '../actions.js';
	import { auditHref } from './filters.js';

	let { data }: PageProps = $props();

	const eventLink = (id: string) => resolve(localizeHref(`/admin/events/${id}`) as Href);
	// Beside an event, the business narrows the log; in its own list it leads to its events.
	const businessLink = (id: string) =>
		resolve(
			(data.filters.list === 'businesses'
				? localizeHref(`/admin/events?business=${id}`)
				: auditHref({ business: id })) as Href
		);
	const when = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(iso)
		);
	const list = $derived(data.filters.list);
	const lists = $derived([
		{ value: 'events' as const, label: m.admin_nav_events() },
		{ value: 'businesses' as const, label: m.admin_nav_businesses() },
		{ value: 'retries' as const, label: m.admin_audit_retries() }
	]);
	const filtered = $derived(Boolean(data.filters.event || data.filters.business));

	let loading = $state(false);
	beforeNavigate(({ to }) => (loading = to?.route.id === page.route.id));
	afterNavigate(() => (loading = false));
</script>

<svelte:head>
	<title>{m.admin_nav_audit()} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet why(a: { message: string | null; reason: string | null })}
	{#if a.message}<p class="font-mono text-sm break-words text-muted">{a.message}</p>{/if}
	{#if a.reason}<p class="max-w-[28rem] break-words whitespace-pre-line">{a.reason}</p>{/if}
{/snippet}

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.admin_nav_audit()}
	</h1>
	<p class="mt-1 text-lg text-muted">{m.admin_audit_lead()}</p>

	<nav aria-label={m.admin_audit_list()} class="mt-8">
		<ul class="seg flex-wrap">
			{#each lists as l (l.value)}
				<li>
					<a
						href={resolve(auditHref({ list: l.value }) as Href)}
						aria-current={l.value === list ? 'page' : undefined}>{l.label}</a
					>
				</li>
			{/each}
		</ul>
	</nav>

	{#if filtered}
		<div class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2" data-filter>
			<div class="font-medium">
				{#if data.filters.event}
					<p>{m.admin_audit_only_event({ name: data.only.event ?? m.admin_audit_this_event() })}</p>
				{/if}
				{#if data.filters.business}
					<p>
						{m.admin_audit_only_business({
							name: data.only.business ?? m.admin_business_unknown()
						})}
					</p>
				{/if}
			</div>
			<Button href={resolve(auditHref({}) as Href)} variant="ghost">{m.admin_audit_all()}</Button>
		</div>
	{/if}

	<section aria-labelledby="audit" class="mt-8 flex min-w-0 flex-col gap-4" aria-busy={loading}>
		<h2 id="audit" class="sr-only">{m.admin_nav_audit()}</h2>
		{#if data.rows === null}
			<div class="max-w-[39rem]">
				<EmptyState title={m.admin_audit_error_title()} body={m.studio_error_body()}>
					{#snippet action()}
						<Button href={resolve((page.url.pathname + page.url.search) as Href)} variant="outline"
							>{m.studio_retry()}</Button
						>
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.rows.length === 0 && !data.more}
			<div class="max-w-[39rem]">
				<EmptyState
					title={m.admin_audit_empty_title()}
					body={filtered
						? m.admin_audit_none_body()
						: list === 'businesses'
							? m.admin_audit_empty_businesses()
							: list === 'retries'
								? m.admin_audit_empty_retries()
								: m.admin_audit_empty_body()}
				/>
			</div>
		{:else}
			<div class="table-wrap hidden lg:block">
				<table class="table" aria-labelledby="audit">
					<thead>
						<tr>
							<th scope="col">{m.admin_audit_col_when()}</th>
							<th scope="col">{m.admin_audit_col_what()}</th>
							{#if list !== 'businesses'}<th scope="col">{m.admin_col_event()}</th>{/if}
							{#if list !== 'retries'}<th scope="col">{m.admin_col_business()}</th>{/if}
						</tr>
					</thead>
					<tbody>
						{#each data.rows as a (a.id)}
							<tr data-audit={a.id} class="align-top">
								<td>
									<time datetime={a.at} class="whitespace-nowrap">{when(a.at)}</time>
									<p class="text-sm break-all text-muted">
										{m.admin_history_by({ email: a.actor })}
									</p>
								</td>
								<td>
									<p class="font-bold">{actionLabel(a.action)}</p>
									{@render why(a)}
								</td>
								{#if list !== 'businesses'}
									<td>
										{#if a.eventId}
											<a class="font-bold underline underline-offset-4" href={eventLink(a.eventId)}
												>{a.event ?? m.problems_event()}</a
											>
										{:else}—{/if}
									</td>
								{/if}
								{#if a.businessId}
									<td>
										<a class="underline underline-offset-4" href={businessLink(a.businessId)}
											>{a.business ?? m.admin_business_unknown()}</a
										>
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<ol class="border-t-2 border-line-strong lg:hidden" aria-labelledby="audit">
				{#each data.rows as a (a.id)}
					<li data-audit={a.id} class="flex flex-col gap-1 border-b border-line py-4">
						<h3 class="text-lg font-bold">
							{actionLabel(a.action)}{#if a.eventId}:
								<a class="underline underline-offset-4" href={eventLink(a.eventId)}
									>{a.event ?? m.problems_event()}</a
								>{/if}
						</h3>
						<p class="text-sm break-words text-muted">
							<time datetime={a.at}>{when(a.at)}</time> · {m.admin_history_by({ email: a.actor })}
						</p>
						{@render why(a)}
						{#if a.businessId}
							<p class="text-sm">
								<a
									class="inline-flex min-h-11 items-center underline underline-offset-4"
									href={businessLink(a.businessId)}>{a.business ?? m.admin_business_unknown()}</a
								>
							</p>
						{/if}
					</li>
				{/each}
			</ol>
			{#if data.nextCursor || data.more}
				<nav aria-label={m.admin_nav_audit()} class="mt-2 flex flex-wrap gap-4">
					{#if data.more}
						<Button href={resolve(auditHref(data.filters) as Href)} variant="ghost"
							>{m.admin_first()}</Button
						>
					{/if}
					{#if data.nextCursor}
						<Button
							href={resolve(auditHref(data.filters, data.nextCursor) as Href)}
							variant="outline"
							{loading}>{m.admin_more()}</Button
						>
					{/if}
				</nav>
			{/if}
		{/if}
	</section>
</div>
