<script lang="ts">
	// Checkout (S6): what is held, the time left on the server's clock, the sample cards and Pay.
	// Pay is a plain form post (works without JavaScript); `enhance` keeps the chosen card and
	// says what went wrong in place.
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Href } from '#lib/href.js';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import {
		LAST_MINUTE_MS,
		clockOffset,
		formatRemaining,
		remainingMs
	} from '#lib/components/hold-bar/countdown.js';
	import { RadioCards, type RadioCardOption } from '#lib/components/radio-cards/index.js';
	import { eventDate, money } from '#lib/format.js';
	import PriceLines from '#lib/orders/PriceLines.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import type { PayFailure } from './+page.server';

	let { data, form }: PageProps = $props();

	const locale = $derived(getLocale());
	const cards: RadioCardOption[] = [
		{ value: 'tok_ok', label: m.card_ok(), description: m.card_ok_hint() },
		{ value: 'tok_declined', label: m.card_declined(), description: m.card_declined_hint() },
		{ value: 'tok_flaky', label: m.card_flaky(), description: m.card_flaky_hint() }
	];

	// svelte-ignore state_referenced_locally
	let card = $state(form?.card || 'tok_ok');
	// svelte-ignore state_referenced_locally
	let attempt = $state(form?.attempt ?? 0);
	let paying = $state(false);

	function noticeFor(failure: PayFailure | undefined): string {
		switch (failure) {
			case undefined:
				return '';
			case 'card':
				return m.pay_card();
			case 'in_progress':
				return m.pay_in_progress();
			case 'busy':
				return m.pay_busy();
			case 'gone':
			case 'lapsed':
			case 'paid':
				return ''; // the page reloads into the matching state
			case 'price_changed':
				return price
					? m.pay_price_changed({ total: money(price.totalCents, price.currency, locale) })
					: '';
			default:
				return m.pay_unavailable();
		}
	}
	// What the buyer pays: ticketmesh's quote, or the new price a refused order brought back
	// (decision 2), which the next submit confirms.
	// svelte-ignore state_referenced_locally
	let changed = $state(form?.price ?? null);
	const price = $derived(changed ?? data.price);
	const free = $derived(price?.totalCents === 0);
	// svelte-ignore state_referenced_locally
	let notice = $state(noticeFor(form?.failure));

	// The countdown, as in the hold bar: the server's clock, corrected on arrival.
	const hold = $derived(data.hold);
	let now = $state(Date.now());
	let offset = $state(0);
	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});
	$effect(() => {
		if (!hold) return;
		const arrived = Date.now();
		offset = clockOffset(hold.serverNow, arrived);
		now = arrived;
	});
	const left = $derived(hold ? remainingMs(hold.expiresAt, offset, now) : 0);
	// At zero the hold lapses on the server too: read it again, and the page says so.
	$effect(() => {
		if (!hold || left > 0) return;
		const timer = setTimeout(() => void refreshAll(), 1000);
		return () => clearTimeout(timer);
	});

	const eventHref = $derived(
		resolve(localizeHref(data.event ? `/events/${data.event.slug}` : '/') as Href)
	);
</script>

<svelte:head>
	<title>{m.checkout_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class={hold ? 'page py-8' : 'page-narrow py-8 [--narrow:39rem]'}>
	{#if !hold}
		{@const gone = data.gone}
		<EmptyState
			level={1}
			title={gone === 'cancelled'
				? m.checkout_cancelled_title()
				: gone === 'paid'
					? m.checkout_paid_title()
					: gone === 'lapsed'
						? m.checkout_lapsed_title()
						: m.checkout_gone_title()}
			body={gone === 'cancelled'
				? m.checkout_cancelled_body({ reason: data.reason ?? '' })
				: gone === 'paid'
					? m.checkout_paid_body()
					: gone === 'lapsed'
						? m.checkout_lapsed_body()
						: m.checkout_gone_body()}
		>
			{#snippet action()}
				<Button href={eventHref}>{data.event ? m.checkout_back() : m.checkout_home()}</Button>
			{/snippet}
		</EmptyState>
	{:else}
		{@const event = data.event!}
		<!--
			From 1024 px (desktop pass B2) what is held beside what to pay with: the total, the cards
			and Pay in a column that stays in view. On a phone, one column as before.
		-->
		<div class="split">
			<div class="min-w-0">
				<h1 class="font-display text-4xl uppercase sm:text-5xl">{m.checkout_title()}</h1>

				<section aria-labelledby="checkout-hold" class="mt-6 border-y-2 border-line-strong py-4">
					<h2 id="checkout-hold" class="text-xl font-bold">{event.name}</h2>
					<p class="text-muted">
						{eventDate(event.startsAt, locale)} · {event.venue.name}, {event.venue.city}
					</p>
					<p class="mt-3 font-semibold">{hold.seats.join(', ')}</p>
					<div class="mt-3">
						<p
							role="timer"
							aria-label={m.hold_timer_label()}
							class="numeric font-bold tabular-nums {left <= LAST_MINUTE_MS
								? 'underline decoration-2 underline-offset-4'
								: ''}"
						>
							{m.hold_left({ time: formatRemaining(left) })}
						</p>
					</div>
				</section>
				<p class="mt-6">
					<a href={eventHref} class="font-semibold underline underline-offset-4"
						>{m.checkout_back()}</a
					>
				</p>
			</div>

			<div class="split-aside">
				<div class="border-t-2 border-line-strong pt-4">
					<PriceLines {...price!} />
				</div>
				<form
					method="POST"
					action="?/pay"
					class="mt-8 flex flex-col gap-6"
					use:enhance={() => {
						paying = true;
						notice = '';
						return async ({ update, result }) => {
							await update({ reset: false });
							paying = false;
							if (result.type !== 'failure') return;
							const failure = result.data?.failure as PayFailure | undefined;
							if (typeof result.data?.attempt === 'number') attempt = result.data.attempt;
							if (failure === 'price_changed' && result.data?.price)
								changed = result.data.price as typeof changed;
							// The hold changed under the page: read it again, so the page shows what it is.
							if (failure === 'gone' || failure === 'lapsed' || failure === 'paid')
								await refreshAll();
							else notice = noticeFor(failure);
						};
					}}
				>
					{#if free}
						<p class="font-semibold">{m.checkout_free()}</p>
					{:else}
						<RadioCards
							legend={m.checkout_cards()}
							hint={m.checkout_cards_hint()}
							name="card"
							options={cards}
							bind:value={card}
							required
						/>
					{/if}
					<input type="hidden" name="expected" value={price!.totalCents} />
					{#if data.code}<input type="hidden" name="code" value={data.code} />{/if}
					<input type="hidden" name="page" value={data.payPage} />
					<input type="hidden" name="attempt" value={attempt} />
					<p class="text-sm font-semibold text-danger" role="status">{notice}</p>
					<Button type="submit" size="lg" full loading={paying}>
						{free
							? m.checkout_get_tickets()
							: m.checkout_pay({ total: money(price!.totalCents, price!.currency, locale) })}
					</Button>
				</form>
			</div>
		</div>
	{/if}
</div>
