<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { page } from '$app/state';
	import type { Availability } from '#lib/api/schemas.js';
	import { SeatLegend, SeatMap, layoutBlocks } from '#lib/components/seat-map/index.js';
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

	<section aria-labelledby="tickets" class="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
		<h2 id="tickets" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
			{m.event_prices()}
		</h2>
		{#if limit}<p class="mt-2 text-muted">{limit}</p>{/if}
		<ul class="mt-4 divide-y divide-line border-y border-line">
			{#each event.blocks as block (block.id)}
				<li class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
					<span class="font-semibold">{block.name}</span>
					<span class="text-sm text-muted">
						{block.kind === 'standing' ? m.event_standing() : m.event_seated()} ·
						{m.event_places({ count: block.places })}
					</span>
					<span class="numeric ml-auto font-semibold"
						>{money(block.priceCents, event.currency, locale)}</span
					>
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="seats" class="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
		<h2 id="seats" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
			{m.map_title()}
		</h2>
		<div class="mt-3 flex flex-col gap-2">
			<SeatLegend />
			<p class="text-sm text-muted" aria-live="polite">
				{failed ? m.map_unavailable() : loaded ? m.map_hint() : m.map_checking()}
			</p>
		</div>
		<div class="mt-5 flex flex-col gap-8">
			{#each layout as block (block.id)}
				<div>
					<h3 class="text-lg font-semibold">
						{block.name}
						<span class="font-normal text-muted"
							>· {money(block.priceCents, event.currency, locale)}</span
						>
					</h3>
					{#if block.kind === 'seated'}
						<div class="mt-3">
							<SeatMap
								layout={block}
								states={loaded ? seatStates : null}
								currency={event.currency}
								{locale}
							/>
						</div>
					{:else}
						{@const zone = zones?.[block.id]}
						<p class="mt-1 text-muted">
							{zone
								? m.map_zone_left({ available: zone.available, capacity: block.capacity })
								: m.map_zone_capacity({ capacity: block.capacity })}
						</p>
					{/if}
				</div>
			{/each}
		</div>
	</section>
</article>
