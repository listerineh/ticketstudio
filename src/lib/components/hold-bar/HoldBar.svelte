<script lang="ts">
	// The buyer's hold, as the poster's yellow action band: what is held, the total, the time
	// left on the server's clock, and Release. Fixed to the bottom on phones, so it stays in
	// reach while the buyer looks around; in the page's flow from `sm` up.
	// Release is a plain form post (no JavaScript needed); `enhance` keeps the page in place.
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { LAST_MINUTE_MS, clockOffset, formatRemaining, remainingMs } from './countdown.js';

	let {
		holdId,
		expiresAt,
		serverNow,
		seats,
		total,
		seatIds,
		zones = '',
		releaseAction,
		payHref,
		onrelease,
		onexpire
	}: {
		holdId: string;
		/** When the hold lapses, on the server's clock. */
		expiresAt: string;
		/** The server's clock when the page read the hold (ms since the epoch). */
		serverNow: number;
		/** What is held, named for people: "Platea A-2, Pista × 2". */
		seats: string;
		/** The total, formatted. */
		total: string;
		seatIds: readonly string[];
		/** The held places, as `?zones=` reads them (`pista:2`): Release gives them back too. */
		zones?: string;
		/** Where Release posts: a page with a `release` action. */
		releaseAction: string;
		/** Checkout for this hold; Pay is the bar's first move. */
		payHref?: string;
		/**
		 * Called once the server released the hold, before the page moves on: whatever shows
		 * the seats should read them free first.
		 */
		onrelease?: () => Promise<void>;
		/** Called once, a moment after the countdown reaches zero. */
		onexpire?: () => void;
	} = $props();

	// The first render (server, then hydration) counts on the server's clock; on mount the
	// browser measures how far its own clock is off and ticks every second from there.
	// svelte-ignore state_referenced_locally
	let now = $state(serverNow);
	let offset = $state(0);
	let releasing = $state(false);
	let failed = $state(false);

	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	// Each hold the page reads brings the server's time again: measure the offset anew.
	$effect(() => {
		const arrived = Date.now();
		offset = clockOffset(serverNow, arrived);
		now = arrived;
	});

	const left = $derived(remainingMs(expiresAt, offset, now));
	const lastMinute = $derived(left <= LAST_MINUTE_MS);
	const message = $derived(
		failed ? m.hold_release_failed() : lastMinute ? m.hold_last_minute() : ''
	);

	// At zero the hold lapses on the server too; wait a moment so the page reads it lapsed.
	$effect(() => {
		if (left > 0 || !onexpire) return;
		const timer = setTimeout(onexpire, 1000);
		return () => clearTimeout(timer);
	});
</script>

<aside
	aria-labelledby="hold-title"
	class="hold-bar fixed inset-x-0 bottom-0 z-20 border-t-2 border-band-text bg-band-action text-band-text sm:static sm:mx-auto sm:mt-8 sm:max-w-6xl sm:border-2"
>
	<div class="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
		<div class="min-w-0 flex-1">
			<p id="hold-title" class="font-display text-xl uppercase">{m.held_title()}</p>
			<p class="numeric truncate font-semibold">{m.held_seats({ seats, total })}</p>
		</div>
		<p
			role="timer"
			aria-label={m.hold_timer_label()}
			class="numeric text-2xl font-bold tabular-nums {lastMinute
				? 'underline decoration-2 underline-offset-4'
				: ''}"
		>
			{m.hold_left({ time: formatRemaining(left) })}
		</p>
		{#if payHref && left > 0}
			<Button href={payHref} variant="onBand">{m.hold_pay()}</Button>
		{/if}
		<form
			method="POST"
			action={releaseAction}
			use:enhance={() => {
				releasing = true;
				failed = false;
				return async ({ update, result }) => {
					if (result.type === 'redirect') await onrelease?.();
					await update();
					releasing = false;
					failed = result.type === 'failure' || result.type === 'error';
				};
			}}
		>
			<input type="hidden" name="holdId" value={holdId} />
			<input type="hidden" name="seats" value={seatIds.join(',')} />
			<input type="hidden" name="zones" value={zones} />
			<Button type="submit" variant="onBand" loading={releasing}>{m.hold_release()}</Button>
		</form>
	</div>
	<!-- Said once, not every second: the timer itself is not a live region. -->
	<p class={message ? 'px-4 pb-2 text-sm font-semibold sm:px-6' : 'sr-only'} aria-live="polite">
		{message}
	</p>
</aside>

<style>
	/* The bar slides up when a hold appears (desktop pass B4), on the motion tokens: from the
	   screen's bottom on a phone, a short rise where it sits in the page. It works at once. */
	.hold-bar {
		transition: translate var(--duration-base) var(--ease-out);
		@starting-style {
			translate: 0 100%;
		}
	}
	@media (width >= 40rem) {
		.hold-bar {
			@starting-style {
				translate: 0 1rem;
			}
		}
	}
</style>
