<script lang="ts">
	// A section's seat picker, below the event's plan (the layout): its map or standing
	// places, the buyer's pick and the hold. Its own route, so a shared event link loads none
	// of this; seat states come from the layout's live availability.
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { afterNavigate, goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Button } from '#lib/components/button/index.js';
	import { getLive } from '#lib/components/seat-map/live.svelte.js';
	import SeatLegend from '#lib/components/seat-map/SeatLegend.svelte';
	import SeatMap from '#lib/components/seat-map/SeatMap.svelte';
	import { layoutBlocks, seatLabel } from '#lib/components/seat-map/seat-model.js';
	import {
		parseSeats,
		pruneTaken,
		selectionLimit,
		serializeSeats,
		toggleSeat
	} from '#lib/components/seat-map/selection.js';
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const live = getLive();
	const event = $derived(data.event);
	const locale = $derived(getLocale());
	const layout = $derived(layoutBlocks(event.layout));
	// The load answered 404 for any other section, so this one exists.
	const block = $derived(layout.find((b) => b.id === page.params.section) ?? layout[0]);

	// The pick lives in `?seats=`: it survives a reload and the trip through logging in.
	// Changing it is a shallow URL update: no navigation, no data reload.
	// After a hold attempt the server's answer wins: what is left after a 409, or nothing after a
	// hold (the hold itself shows instead). Otherwise the URL's pick.
	// svelte-ignore state_referenced_locally
	let picked = $state<string[]>(
		form?.held ? [] : (form?.seats ?? parseSeats(page.url.searchParams.get('seats')))
	);
	// svelte-ignore state_referenced_locally
	let notice = $state(noticeFor(form));
	let holding = $state(false);
	// svelte-ignore state_referenced_locally
	let attempt = $state(form?.attempt ?? 0);
	// The buyer's active hold, from the layout's load; its bar is drawn there.
	const hold = $derived(data.hold);
	const pickLimit = $derived(selectionLimit(event.limits));

	/** The seats a 409 named, from the action's answer. */
	function takenIn(answer: unknown): string[] {
		return answer && typeof answer === 'object' && 'taken' in answer && Array.isArray(answer.taken)
			? answer.taken.filter((s): s is string => typeof s === 'string')
			: [];
	}

	/** What the hold action's answer says to the buyer; also rendered on the server (no JS). */
	function noticeFor(answer: typeof form): string {
		if (!answer || answer.held) return '';
		switch (answer.failure) {
			case 'taken':
				return m.sel_taken({ seats: takenIn(answer).map(seatName).join(', ') });
			case 'limit':
				return m.sel_limit({ count: selectionLimit(event.limits) });
			case 'busy':
				return m.hold_busy();
			case 'empty':
				return m.hold_empty();
			case 'active': // a hold from another tab: its bar and "you're holding seats" show instead
			case 'release': // the bar says so itself
			case undefined:
				return '';
			default:
				return m.hold_unavailable();
		}
	}

	// Each answer from the hold action: keep the pick in step and say what happened.
	$effect(() => {
		if (!form) return;
		if (form.attempt !== undefined) attempt = form.attempt;
		const answer = form;
		// Only the answer is a dependency: setPicked reads the URL, which it also changes.
		untrack(() => {
			if (answer.held) {
				setPicked([]);
				notice = '';
				return;
			}
			if (answer.seats) setPicked(answer.seats);
			notice = noticeFor(answer);
		});
	});

	// A navigation that brings a pick takes it: a released or lapsed hold gives its seats back
	// as `?seats=`, and this page stays mounted across that navigation. One without `?seats=`
	// leaves the pick alone: a hold attempt's answer also arrives as a navigation, to the
	// action's URL, and the pick it keeps comes from the answer instead.
	afterNavigate(({ to }) => {
		const seats = to?.url.searchParams.get('seats');
		if (!seats) return;
		const next = parseSeats(seats);
		if (serializeSeats(next) !== serializeSeats(picked)) picked = next;
	});

	// A picked seat someone else took meanwhile leaves the pick, and the buyer is told.
	$effect(() => {
		if (live.version < 0) return;
		untrack(() => {
			const pruned = pruneTaken(picked, live.states);
			if (!pruned.taken.length) return;
			setPicked(pruned.seats);
			notice = m.sel_taken({ seats: pruned.taken.map(seatName).join(', ') });
		});
	});

	const priceOf = $derived(
		new Map(
			layout.flatMap((b) =>
				b.kind === 'seated'
					? b.rows.flatMap((r) => r.seats.map((s) => [s.id, b.priceCents] as const))
					: []
			)
		)
	);
	const total = $derived(picked.reduce((sum, id) => sum + (priceOf.get(id) ?? 0), 0));

	function setPicked(next: string[]) {
		picked = next;
		const url = new URL(page.url.href);
		if (next.length) url.searchParams.set('seats', serializeSeats(next));
		else url.searchParams.delete('seats');
		// Same page, only its query changes (a shallow update: no navigation, no data reload);
		// the path is already the resolved, localized one.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(url, { shallow: true, replace: true, state: {} });
	}

	function onToggle(id: string) {
		const result = toggleSeat(picked, id, live.states, pickLimit);
		if (result.refused === 'limit')
			notice = pickLimit === 1 ? m.sel_limit_one() : m.sel_limit({ count: pickLimit });
		else if (result.refused === 'unavailable') notice = m.sel_unavailable();
		else notice = '';
		if (!result.refused) setPicked(result.seats);
	}

	/** "Platea B-4": the section's name and the seat's row and number. */
	// A function declaration, not a const: the first notice (rendered on the server) uses it
	// before this line runs.
	function seatName(id: string): string {
		return seatLabel(layout, id);
	}
</script>

<svelte:head>
	<title>{block.name} · {event.name} · {m.app_name()}</title>
	<link rel="canonical" href={page.url.origin + page.url.pathname} />
</svelte:head>

<section
	id="section"
	aria-labelledby="section-title"
	class="mx-auto mt-8 max-w-6xl scroll-mt-4 px-4 sm:px-6"
>
	<h2 id="section-title" class="text-2xl font-bold">
		{block.name}
		<span class="font-normal text-muted">· {money(block.priceCents, event.currency, locale)}</span>
	</h2>
	{#if block.kind === 'seated'}
		<div class="mt-3 flex flex-col gap-2">
			<SeatLegend />
			<p class="text-sm text-muted">{m.map_hint()}</p>
		</div>
		<div class="mt-4">
			<SeatMap
				layout={block}
				states={live.states}
				currency={event.currency}
				{locale}
				selected={new Set(picked)}
				ontoggle={onToggle}
			/>
		</div>
	{:else}
		{@const zone = live.zones?.[block.id]}
		<p class="mt-2 text-muted">
			{zone
				? m.map_zone_left({ available: zone.available, capacity: block.capacity })
				: m.map_zone_capacity({ capacity: block.capacity })}
		</p>
		<!-- Standing holds arrive with slice (d): shown, disabled and said, never faked. -->
		<label class="mt-4 flex items-center gap-3">
			<span class="font-semibold">{m.standing_quantity()}</span>
			<input
				type="number"
				value="1"
				min="1"
				disabled
				class="w-20 border border-line bg-ground px-3 py-2 opacity-50"
			/>
		</label>
		<p class="mt-2 text-sm text-muted">{m.standing_soon()}</p>
	{/if}
</section>

<section
	aria-label={m.sel_summary({
		count: picked.length,
		total: money(total, event.currency, locale)
	})}
	class="mx-auto mt-8 max-w-6xl px-4 sm:px-6"
>
	<p class="text-sm font-semibold text-danger" role="status">{notice}</p>
	{#if hold}
		<p class="mt-2 text-sm text-muted">{m.hold_active()}</p>
	{:else if picked.length}
		<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-line py-3">
			<p class="numeric font-semibold">
				{m.sel_summary({ count: picked.length, total: money(total, event.currency, locale) })}
			</p>
			<p class="text-sm text-muted">{picked.map(seatName).join(', ')}</p>
			<button
				type="button"
				class="ml-auto min-h-11 text-sm font-semibold underline underline-offset-4"
				onclick={() => setPicked([])}
			>
				{m.sel_clear()}
			</button>
		</div>
		<!--
			A plain form: it works without JavaScript, and an anonymous visitor is sent to log in
			and back to this section with the same pick.
		-->
		<form
			method="POST"
			action="?/hold"
			class="mt-3"
			use:enhance={() => {
				holding = true;
				return async ({ update, result }) => {
					await update({ reset: false });
					holding = false;
					if (result.type !== 'failure') return;
					void live.refresh();
					// Held from another tab: read the layout again, so its hold shows here too.
					if (result.data?.failure === 'active') await refreshAll();
				};
			}}
		>
			<input type="hidden" name="seats" value={serializeSeats(picked)} />
			<input type="hidden" name="page" value={data.holdPage} />
			<input type="hidden" name="attempt" value={attempt} />
			<Button type="submit" full loading={holding}>
				{m.hold_button({ count: picked.length })}
			</Button>
		</form>
	{:else}
		<p class="mt-2 text-sm text-muted">{m.sel_none()}</p>
	{/if}
</section>
