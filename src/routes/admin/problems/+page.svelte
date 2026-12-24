<script lang="ts">
	// Problems (F6 slice d, A9): what an admin can act on, newest first, and beside it the payments
	// refused in the last 7 days, which are a buyer's everyday event and so only counts. A message
	// has its retry in a disclosure of its own row, a plain form that asks for the reason, so all
	// of it works without JavaScript and ships none. An unfinished refund has nothing to press: it
	// waits at the payment provider, or failed there, where only a person can make it again.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { inputClasses } from '#lib/components/text-input/input-classes.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import { auditHref } from '../audit/filters.js';
	import { REASON_MAX } from '../events/[id]/reason.js';
	import type { PageProps } from './$types';
	import { problemsHref, retryAction } from './retry.js';

	let { data, form }: PageProps = $props();

	const eventLink = (id: string) => resolve(localizeHref(`/admin/events/${id}`) as Href);
	const when = (iso: string) => eventDate(iso, getLocale());
	const day = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
			new Date(iso)
		);
	const refused = $derived(
		form?.failure === 'already_retried'
			? m.problems_already_retried()
			: form?.failure === 'gone'
				? m.problems_gone()
				: null
	);
</script>

<svelte:head>
	<title>{m.admin_nav_problems()} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet fact(label: string, value: string)}
	<div class="min-w-0">
		<dt class="text-sm text-muted">{label}</dt>
		<dd class="font-mono text-sm break-words">{value}</dd>
	</div>
{/snippet}

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.admin_nav_problems()}
	</h1>
	<p class="mt-1 max-w-[60ch] text-lg text-muted">{m.problems_lead()}</p>
	{#if refused}
		<p role="alert" class="mt-4 font-medium text-danger">{refused}</p>
	{:else if data.retried && !form}
		<p role="status" class="mt-4 font-semibold">
			{m.problems_retried()}
			<a
				class="inline-flex min-h-11 items-center underline underline-offset-4"
				href={resolve(auditHref({ list: 'retries' }) as Href)}>{m.problems_see_retries()}</a
			>
		</p>
	{/if}

	{#if data.problems === null}
		<div class="mt-8 max-w-[39rem]">
			<EmptyState title={m.problems_error_title()} body={m.studio_error_body()}>
				{#snippet action()}
					<Button href={resolve(problemsHref(data.cursor) as Href)} variant="outline"
						>{m.studio_retry()}</Button
					>
				{/snippet}
			</EmptyState>
		</div>
	{:else}
		<div class="split mt-8">
			<section aria-labelledby="problems" class="flex min-w-0 flex-col gap-4">
				<h2 id="problems" class="font-display text-2xl uppercase">{m.problems_open()}</h2>
				{#if data.problems.length === 0}
					<EmptyState title={m.problems_none_title()} body={m.problems_none_body()} />
				{:else}
					<ol class="border-t-2 border-line-strong" aria-labelledby="problems">
						{#each data.problems as p (p.id)}
							{@const again = form && 'id' in form && form.id === p.id ? form : null}
							<li
								id={p.id}
								data-problem={p.id}
								class="flex scroll-mt-24 flex-col gap-3 border-b border-line py-5"
							>
								<div>
									<h3 class="text-lg font-bold">
										{p.kind === 'dead_letter' ? m.problems_letter() : m.problems_refund()}
									</h3>
									<p class="text-sm text-muted">
										<time datetime={p.at}>{when(p.at)}</time>
										{#if p.kind === 'dead_letter' && p.retries > 0}
											· {m.problems_retries({ count: p.retries })}
										{/if}
									</p>
								</div>
								{#if p.eventId}
									<p>
										<a
											class="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
											href={eventLink(p.eventId)}>{p.event ?? m.problems_event()}</a
										>
									</p>
								{/if}
								<dl class="grid gap-x-8 gap-y-3 sm:grid-cols-2">
									{#if p.kind === 'dead_letter'}
										{@render fact(m.problems_message(), p.subject)}
										{@render fact(m.problems_consumer(), p.consumer)}
										<div class="min-w-0 sm:col-span-2">
											<dt class="text-sm text-muted">{m.problems_reason()}</dt>
											<dd class="font-mono text-sm break-words">{p.error}</dd>
										</div>
									{:else}
										{@render fact(
											m.problems_amount(),
											money(p.amountCents, p.currency, getLocale())
										)}
										<div>
											<dt class="text-sm text-muted">{m.problems_why()}</dt>
											<dd class="text-sm">
												{p.cause === 'event_cancelled'
													? m.problems_cause_cancelled()
													: m.problems_cause_lapsed()}
											</dd>
										</div>
									{/if}
									{#if p.orderId}{@render fact(m.problems_order(), p.orderId)}{/if}
								</dl>
								{#if p.kind === 'dead_letter'}
									<details open={again !== null}>
										<summary
											class="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4"
											>{m.problems_retry()}</summary
										>
										<form
											method="POST"
											action={retryAction(p.id, data.cursor)}
											class="mt-3 flex max-w-[40rem] flex-col gap-4"
										>
											{#if again?.failure === 'unavailable'}<p
													role="alert"
													class="font-medium text-danger"
												>
													{m.auth_error_unavailable()}
												</p>{/if}
											<p class="text-sm text-muted">{m.problems_retry_body()}</p>
											<input type="hidden" name="id" value={p.id} />
											<Field
												label={m.admin_unpublish_reason()}
												hint={m.admin_unpublish_reason_hint()}
												error={again?.failure === 'invalid'
													? m.admin_unpublish_reason_error()
													: undefined}
												required
											>
												{#snippet children(control)}
													<textarea
														id={control.id}
														name="reason"
														rows="3"
														maxlength={REASON_MAX}
														required
														aria-invalid={control.invalid || undefined}
														aria-describedby={control.describedby}
														class="{inputClasses(control.invalid)} h-auto py-3"
														>{again?.reason ?? ''}</textarea
													>
												{/snippet}
											</Field>
											<div>
												<Button type="submit">{m.problems_send()}</Button>
											</div>
										</form>
									</details>
								{:else}
									<p class="text-sm text-muted">{m.problems_refund_body()}</p>
								{/if}
							</li>
						{/each}
					</ol>
				{/if}
				{#if data.nextCursor || data.cursor}
					<nav aria-label={m.admin_nav_problems()} class="mt-2 flex flex-wrap gap-4">
						{#if data.cursor}
							<Button href={resolve(problemsHref() as Href)} variant="ghost"
								>{m.admin_first()}</Button
							>
						{/if}
						{#if data.nextCursor}
							<Button href={resolve(problemsHref(data.nextCursor) as Href)} variant="outline"
								>{m.admin_more()}</Button
							>
						{/if}
					</nav>
				{/if}
			</section>

			<section aria-labelledby="payments" class="split-aside flex min-w-0 flex-col gap-4">
				<h2 id="payments" class="font-display text-2xl uppercase">{m.problems_payments()}</h2>
				<p class="text-sm text-muted">
					{m.problems_payments_body({
						from: day(data.failedPayments.from),
						to: day(data.failedPayments.to)
					})}
				</p>
				{#if data.failedPayments.rows.length === 0}
					<p class="border-t-2 border-line-strong pt-4">{m.problems_payments_none()}</p>
				{:else}
					<div class="table-wrap">
						<table class="table" aria-labelledby="payments">
							<thead>
								<tr>
									<th scope="col">{m.reports_day()}</th>
									<th scope="col">{m.problems_why()}</th>
									<th scope="col" class="num">{m.problems_count()}</th>
								</tr>
							</thead>
							<tbody>
								{#each data.failedPayments.rows as r (r.day + r.reason)}
									<tr data-payments={r.reason}>
										<th scope="row">{day(r.day)}</th>
										<td
											>{r.reason === 'declined'
												? m.problems_declined()
												: m.problems_invalid_token()}</td
										>
										<td class="num">{r.count}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>
