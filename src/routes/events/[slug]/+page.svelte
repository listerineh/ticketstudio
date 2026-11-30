<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import type { Availability } from '#lib/api/schemas.js';
	import {
		SeatLegend,
		SeatMap,
		VenuePlan,
		layoutBlocks,
		parseSeats,
		pruneTaken,
		selectionLimit,
		serializeSeats,
		toggleSeat
	} from '#lib/components/seat-map/index.js';
	import { changedSeats, documentVisibility, poll } from '#lib/components/seat-map/poll.js';
	import type { SeatState } from '#lib/api/schemas.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const event = $derived(data.event);
	const locale = $derived(getLocale());
	const date = $derived(eventDate(event.startsAt, locale));
	const from = $derived(m.home_from({ price: money(event.fromCents, event.currency, locale) }));
	const share = $derived(
		m.event_share_description({ date, venue: event.venue.name, city: event.venue.city, from })
	);
	const layout = $derived(layoutBlocks(event.layout));
	// Seat states live in a reactive map: each poll writes only the seats that changed, so a
	// 2,000-seat map repaints a handful of cells, not all of them.
	const seatStates = new SvelteMap<string, SeatState>();
	let zones = $state<Availability['zones'] | null>(null);
	let loaded = $state(false);
	let failed = $state(false);
	let version = -1;

	async function refresh() {
		try {
			const res = await fetch(`${page.url.pathname}/availability?event=${event.id}`);
			if (!res.ok) throw new Error(String(res.status));
			const next: Availability = await res.json();
			failed = false;
			if (next.version === version) return;
			version = next.version;
			for (const [id, state] of changedSeats(seatStates, next.seats)) seatStates.set(id, state);
			zones = next.zones;
			loaded = true;
			// A picked seat someone else took meanwhile leaves the pick, and the buyer is told.
			const pruned = pruneTaken(picked, seatStates);
			if (pruned.taken.length) {
				setPicked(pruned.seats);
				notice = m.sel_taken({ seats: pruned.taken.map(seatName).join(', ') });
			}
		} catch {
			// The map keeps its last known states; the message says they may be out of date.
			failed = true;
		}
	}

	// Seat states arrive after the page shows (the page itself may come from the edge cache),
	// then every 5 s while the page is visible, until slice (c) pushes them instead.
	onMount(() => {
		void refresh();
		return poll(refresh, { intervalMs: 5000, visibility: documentVisibility() });
	});

	// The room plan and the open section live in the URL, so links work without JavaScript and
	// a shared or reloaded URL shows the same thing.
	const openId = $derived.by(() => {
		const id = page.url.searchParams.get('section');
		return layout.some((b) => b.id === id) ? id : null;
	});
	const openBlock = $derived(layout.find((b) => b.id === openId) ?? null);

	// The pick lives in `?seats=` too: it survives a reload and the trip through logging in.
	// Changing it is a shallow URL update: no navigation, no data reload.
	let picked = $state<string[]>(parseSeats(page.url.searchParams.get('seats')));
	let notice = $state('');
	const pickLimit = $derived(selectionLimit(event.limits));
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

	function urlWith(params: Record<string, string | null>) {
		const url = new URL(page.url.href);
		for (const [key, value] of Object.entries(params)) {
			if (value) url.searchParams.set(key, value);
			else url.searchParams.delete(key);
		}
		return url;
	}

	function setPicked(next: string[]) {
		picked = next;
		// Same page, only its query changes: the path is already the resolved, localized one.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(urlWith({ seats: serializeSeats(next) || null }), {});
	}

	function onToggle(id: string) {
		const result = toggleSeat(picked, id, loaded ? seatStates : null, pickLimit);
		if (result.refused === 'limit')
			notice = pickLimit === 1 ? m.sel_limit_one() : m.sel_limit({ count: pickLimit });
		else if (result.refused === 'unavailable') notice = m.sel_unavailable();
		else notice = '';
		if (!result.refused) setPicked(result.seats);
	}

	/** "Platea B-4": the section's name and the seat's row and number. */
	function seatName(id: string): string {
		for (const b of layout) {
			if (b.kind !== 'seated') continue;
			for (const row of b.rows)
				for (const s of row.seats) if (s.id === id) return `${b.name} ${s.row}-${s.number}`;
		}
		return id;
	}

	const sectionHref = (id: string) =>
		urlWith({ section: id === openId ? null : id }).search + '#section' || '?';

	const limit = $derived(
		!event.limits
			? null
			: 'onePerAccount' in event.limits
				? m.event_limit_per_account()
				: m.event_limit_per_order({ count: event.limits.maxPerOrder })
	);
</script>

<svelte:head>
	<title>{event.name} · {m.app_name()}</title>
	<meta name="description" content={share} />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={event.name} />
	<meta property="og:description" content={share} />
	<meta property="og:url" content={page.url.href} />
	<link rel="canonical" href={page.url.href} />
</svelte:head>

<!--
	The show leads (PRODUCT.md): date band, the name, the venue; then what a ticket costs. The
	name is the LCP element and is set in Geist, so the first paint never waits for Anton
	(SPEC.md, phase 1 finding). Anton stays in the section titles.
-->
<article class="pb-16">
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		<time datetime={event.startsAt}>{date}</time>
	</p>
	<header class="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
		<h1 class="text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl">
			{event.name}
		</h1>
		<p class="mt-3 text-lg text-muted">{event.venue.name} · {event.venue.city}</p>
		<p class="mt-1 text-sm text-muted">{m.home_sample_notice()}</p>
	</header>

	<section aria-labelledby="room" class="mx-auto mt-10 max-w-3xl px-4 sm:px-6">
		<h2 id="room" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
			{m.plan_title()}
		</h2>
		{#if limit}<p class="mt-2 text-muted">{limit}</p>{/if}
		<p class="mt-1 text-sm text-muted" aria-live="polite">
			{failed ? m.map_unavailable() : loaded ? m.plan_hint() : m.map_checking()}
		</p>
		<div class="mt-5">
			<VenuePlan
				{layout}
				states={loaded ? seatStates : null}
				{zones}
				currency={event.currency}
				{locale}
				{openId}
				hrefFor={sectionHref}
			/>
		</div>
	</section>

	{#if openBlock}
		<section
			id="section"
			aria-labelledby="section-title"
			class="mx-auto mt-8 max-w-6xl scroll-mt-4 px-4 sm:px-6"
		>
			<h2 id="section-title" class="text-2xl font-bold">
				{openBlock.name}
				<span class="font-normal text-muted"
					>· {money(openBlock.priceCents, event.currency, locale)}</span
				>
			</h2>
			{#if openBlock.kind === 'seated'}
				<div class="mt-3 flex flex-col gap-2">
					<SeatLegend />
					<p class="text-sm text-muted">{m.map_hint()}</p>
				</div>
				<div class="mt-4">
					<SeatMap
						layout={openBlock}
						states={loaded ? seatStates : null}
						currency={event.currency}
						{locale}
						selected={new Set(picked)}
						ontoggle={onToggle}
					/>
				</div>
			{:else}
				{@const zone = zones?.[openBlock.id]}
				<p class="mt-2 text-muted">
					{zone
						? m.map_zone_left({ available: zone.available, capacity: openBlock.capacity })
						: m.map_zone_capacity({ capacity: openBlock.capacity })}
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
	{/if}

	<section
		aria-label={m.sel_summary({
			count: picked.length,
			total: money(total, event.currency, locale)
		})}
		class="mx-auto mt-8 max-w-6xl px-4 sm:px-6"
	>
		<p class="text-sm font-semibold text-danger" role="status">{notice}</p>
		{#if picked.length}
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
		{:else}
			<p class="mt-2 text-sm text-muted">{m.sel_none()}</p>
		{/if}
	</section>
</article>
