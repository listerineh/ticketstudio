<script lang="ts">
	// An event's referral codes (F5 slice a, a4; decision 5): the list, newest first, each code
	// with its discount, its cap, on or off (said in words, never by colour alone) and its link in
	// the share component; then the form for a new one. Everything posts as a plain form, so it
	// works without JavaScript: the code is then made from the name on the server, and both
	// discount fields show with a line saying which kind each is for. With JavaScript the code is
	// suggested as the name is typed, and only the chosen kind's field shows.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { Tag } from '@lucide/svelte';
	import { Badge } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { RadioCards } from '#lib/components/radio-cards/index.js';
	import { ShareLink } from '#lib/components/share/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import { randomSuffix, suggestCode } from '#lib/studio/referral-code.js';
	import type { ReferralFormField } from '#lib/server/referral-form.js';
	import type { PageProps } from './$types';
	import type { ReferralRow } from './+page.server';

	let { data, form }: PageProps = $props();

	const locale = $derived(getLocale());
	const link = (path: string) => resolve(localizeHref(path) as Href);
	const base = $derived(`/studio/events/${data.event.id}/referrals`);
	const count = (n: number) => new Intl.NumberFormat(locale).format(n);
	const cap = (r: ReferralRow) =>
		r.maxTickets === null ? m.referrals_no_cap() : m.referrals_cap({ count: count(r.maxTickets) });

	const discountText = (d: ReferralRow['discount']) =>
		d === null
			? m.referrals_discount_none()
			: d.kind === 'fixed'
				? m.referrals_discount_fixed({ amount: money(d.amountCents, data.event.currency, locale) })
				: m.referrals_discount_percent({ percent: count(d.percent) });

	// The form: what was typed comes back after a refused post.
	const typed = $derived(form && 'values' in form ? form.values : undefined);
	const fields = $derived<ReferralFormField[]>(
		form && 'fields' in form && form.fields ? form.fields : []
	);
	const wrong = (f: ReferralFormField) => fields.includes(f);

	let live = $state(false);
	// What was typed comes back after a refused post, with or without JavaScript: derived, so
	// the server renders it too, and writable, so typing changes it.
	let label = $derived(typed?.label ?? '');
	let code = $derived(typed?.code ?? '');
	let kind = $derived<string>(typed?.discount ?? 'none');
	let touched = $derived(Boolean(typed?.code));
	let busy = $state(false);
	const suffix = randomSuffix();
	onMount(() => (live = true));
	// The suggestion follows the name until the code is typed over (decision 4).
	const suggestion = $derived(label.trim() ? suggestCode(label, suffix) : '');
	const shownCode = $derived(touched || !live ? code : suggestion);

	const create: SubmitFunction = () => {
		busy = true;
		return async ({ result, update }) => {
			await update({ reset: result.type === 'success' });
			busy = false;
			if (result.type === 'success') {
				label = '';
				code = '';
				kind = 'none';
				touched = false;
			}
		};
	};
</script>

<svelte:head>
	<title>{m.referrals_title()} · {data.event.name} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!--
	A code's warning, link and On/Off: under its row in the table, inside its card on a phone.
-->
{#snippet tools(r: ReferralRow)}
	<div class="flex flex-col gap-3">
		{#if r.warning}<p class="max-w-[60ch] font-semibold" data-warning>{r.warning}</p>{/if}
		<ShareLink url={r.url} title={data.event.name}>
			{#snippet actions()}
				<form method="POST" action="?/toggle" use:enhance>
					<input type="hidden" name="code" value={r.code} />
					<input type="hidden" name="active" value={String(!r.active)} />
					<Button type="submit" variant="outline">
						{r.active
							? m.referrals_turn_off({ code: r.code })
							: m.referrals_turn_on({ code: r.code })}
					</Button>
				</form>
			{/snippet}
		</ShareLink>
		{#if !r.active}<p class="text-sm text-muted">{m.referrals_off_hint()}</p>{/if}
	</div>
{/snippet}

<div class="page flex flex-col gap-10 pt-8 pb-16">
	<div class="flex flex-col items-start gap-4">
		<Button href={link(`/studio/events/${data.event.id}`)} variant="ghost"
			>{m.referrals_back()}</Button
		>
		<h1
			class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
		>
			{m.referrals_title()}
		</h1>
		<p class="max-w-[60ch] text-lg">{m.referrals_lead({ event: data.event.name })}</p>
		<Button href={link(`${base}/results`)} variant="outline">{m.referrals_results_link()}</Button>
	</div>

	<!--
		From 1024 px (desktop pass C3) the codes are the main column, a table, and the form to make
		one is beside them, so making a code does not mean scrolling past every code. Not sticky:
		the form is taller than a screen. Below 1024 px the codes, then the form, as before.
	-->
	<div class="split">
		<section aria-labelledby="referral-codes" class="flex min-w-0 flex-col gap-4">
			<h2 id="referral-codes" class="font-display text-2xl uppercase">{m.referrals_list()}</h2>
			{#if form && 'created' in form && form.created}
				<p role="status" class="font-semibold">{m.referrals_created({ code: form.created })}</p>
			{/if}
			{#if data.codes === null}
				<div class="max-w-[39rem]">
					<EmptyState title={m.referrals_error_title()} body={m.studio_error_body()}>
						{#snippet action()}
							<Button
								href={resolve((page.url.pathname + page.url.search) as Href)}
								variant="outline"
							>
								{m.studio_retry()}
							</Button>
						{/snippet}
					</EmptyState>
				</div>
			{:else if data.codes.length === 0 && !data.more}
				<div class="max-w-[39rem]">
					<EmptyState
						icon={Tag}
						title={m.referrals_empty_title()}
						body={m.referrals_empty_body()}
					/>
				</div>
			{:else}
				<!--
				From 1024 px a table (C3): a row of facts per code, and under it, across the table, its link
				and On/Off. Each code is its own tbody, so the two rows stay one group. Below, the cards.
				Both are in the HTML; CSS shows one, as on My tickets.
			-->
				<div class="table-wrap hidden lg:block">
					<table class="table" aria-labelledby="referral-codes">
						<thead>
							<tr>
								<th scope="col">{m.referrals_col_code()}</th>
								<th scope="col">{m.referrals_col_discount()}</th>
								<th scope="col">{m.referrals_col_cap()}</th>
								<th scope="col">{m.referrals_col_status()}</th>
							</tr>
						</thead>
						{#each data.codes as r (r.code)}
							<tbody data-code={r.code}>
								<tr class="border-b-0">
									<th scope="row">
										<span class="block font-bold">{r.label}</span>
										<span class="font-mono text-sm">{r.code}</span>
									</th>
									<td>
										<span class="font-semibold">{discountText(r.discount)}</span>
										{#if r.used}<span class="block text-sm text-muted">{m.referrals_used()}</span
											>{/if}
									</td>
									<td>{cap(r)}</td>
									<td
										><Badge tone={r.active ? 'green' : 'neutral'}
											>{r.active ? m.referrals_on() : m.referrals_off()}</Badge
										></td
									>
								</tr>
								<tr>
									<td colspan="4" class="pt-0 pb-5">{@render tools(r)}</td>
								</tr>
							</tbody>
						{/each}
					</table>
				</div>
				<ul class="border-t-2 border-line-strong lg:hidden" aria-labelledby="referral-codes">
					{#each data.codes as r (r.code)}
						<li class="flex flex-col gap-4 border-b border-line py-5" data-code={r.code}>
							<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
								<div class="min-w-0">
									<h3 class="text-lg font-bold">{r.label}</h3>
									<p class="font-mono text-sm">{r.code}</p>
								</div>
								<Badge tone={r.active ? 'green' : 'neutral'}>
									{r.active ? m.referrals_on() : m.referrals_off()}
								</Badge>
							</div>
							<p class="text-sm">
								<span class="font-semibold">{discountText(r.discount)}</span>
								<span aria-hidden="true"> · </span>
								<span>{cap(r)}</span>
								{#if r.used}
									<span aria-hidden="true"> · </span><span class="text-muted"
										>{m.referrals_used()}</span
									>
								{/if}
							</p>
							{@render tools(r)}
						</li>
					{/each}
				</ul>
				{#if data.nextCursor || data.more}
					<nav aria-label={m.referrals_list()} class="flex flex-wrap gap-4">
						{#if data.more}
							<Button href={link(base)} variant="ghost">{m.referrals_first()}</Button>
						{/if}
						{#if data.nextCursor}
							<Button
								href={`${link(base)}?cursor=${encodeURIComponent(data.nextCursor)}`}
								variant="ghost">{m.referrals_more()}</Button
							>
						{/if}
					</nav>
				{/if}
			{/if}
			{#if form && 'failure' in form && form.failure === 'unavailable' && !('values' in form && form.values)}
				<p role="alert" class="font-semibold text-danger">{m.referrals_unavailable()}</p>
			{/if}
		</section>

		<section aria-labelledby="referral-new" class="flex max-w-[40rem] flex-col gap-6">
			<h2 id="referral-new" class="font-display text-2xl uppercase">{m.referrals_new()}</h2>
			<form method="POST" action="?/create" class="flex flex-col gap-6" use:enhance={create}>
				<Field
					label={m.referrals_label()}
					hint={m.referrals_label_hint()}
					error={wrong('label') ? m.referrals_error_label() : undefined}
					required
				>
					{#snippet children(control)}
						<TextInput
							{control}
							name="label"
							maxlength={80}
							autocomplete="off"
							bind:value={label}
						/>
					{/snippet}
				</Field>
				<Field
					label={m.referrals_code()}
					hint={live ? m.referrals_code_hint_live() : m.referrals_code_hint()}
					error={form && 'failure' in form && form.failure === 'taken'
						? m.referrals_taken()
						: wrong('code')
							? m.referrals_error_code()
							: undefined}
				>
					{#snippet children(control)}
						<TextInput
							{control}
							name="code"
							value={shownCode}
							oninput={(e) => {
								touched = true;
								code = e.currentTarget.value.toUpperCase();
							}}
							maxlength={20}
							autocomplete="off"
							autocapitalize="characters"
							spellcheck={false}
							class="font-mono uppercase"
						/>
					{/snippet}
				</Field>
				{#if live && !touched && shownCode}<input type="hidden" name="suggested" value="1" />{/if}

				<RadioCards
					legend={m.referrals_discount()}
					name="discount"
					bind:value={kind}
					options={[
						{
							value: 'none',
							label: m.referrals_kind_none(),
							description: m.referrals_kind_none_hint()
						},
						{
							value: 'fixed',
							label: m.referrals_kind_fixed(),
							description: m.referrals_kind_fixed_hint({ currency: data.event.currency })
						},
						{
							value: 'percent',
							label: m.referrals_kind_percent(),
							description: m.referrals_kind_percent_hint()
						}
					]}
					hint={wrong('discount') ? m.referrals_error_discount() : undefined}
				/>
				<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
					<div hidden={live && kind !== 'fixed'}>
						<Field
							label={m.referrals_amount({ currency: data.event.currency })}
							hint={m.referrals_amount_hint()}
							error={wrong('amount') ? m.referrals_error_amount() : undefined}
							required={live}
						>
							{#snippet children(control)}
								<TextInput
									{control}
									name="amount"
									inputmode="decimal"
									autocomplete="off"
									value={typed?.amount ?? ''}
									disabled={live && kind !== 'fixed'}
								/>
							{/snippet}
						</Field>
					</div>
					<div hidden={live && kind !== 'percent'}>
						<Field
							label={m.referrals_percent()}
							hint={m.referrals_percent_hint()}
							error={wrong('percent') ? m.referrals_error_percent() : undefined}
							required={live}
						>
							{#snippet children(control)}
								<TextInput
									{control}
									name="percent"
									inputmode="numeric"
									autocomplete="off"
									value={typed?.percent ?? ''}
									disabled={live && kind !== 'percent'}
								/>
							{/snippet}
						</Field>
					</div>
				</div>
				<Field
					label={m.referrals_max()}
					hint={m.referrals_max_hint()}
					error={wrong('maxTickets') ? m.referrals_error_max() : undefined}
				>
					{#snippet children(control)}
						<TextInput
							{control}
							name="maxTickets"
							inputmode="numeric"
							autocomplete="off"
							value={typed?.maxTickets ?? ''}
							class="max-w-40"
						/>
					{/snippet}
				</Field>
				{#if form && 'failure' in form && form.failure === 'unavailable' && 'values' in form && form.values}
					<p role="alert" class="font-semibold text-danger">{m.referrals_unavailable()}</p>
				{:else if form && 'message' in form}
					<p role="alert" class="font-semibold text-danger">{form.message}</p>
				{/if}
				<div><Button type="submit" loading={busy}>{m.referrals_create()}</Button></div>
			</form>
		</section>
	</div>
</div>
