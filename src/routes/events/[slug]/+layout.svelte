<script lang="ts">
	// The show and its room, shared by the event page and each section's seat picker: the
	// date band, the name, the venue, then the plan with live availability. The picker
	// (map, pick, hold) is its own route, so a shared event link loads none of it.
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { HoldBar } from '#lib/components/hold-bar/index.js';
	import { LiveAvailability, setLive } from '#lib/components/seat-map/live.svelte.js';
	import { pickLabels } from '#lib/components/seat-map/pick-labels.js';
	import { layoutBlocks, sectionOf } from '#lib/components/seat-map/seat-model.js';
	import VenuePlan from '#lib/components/seat-map/VenuePlan.svelte';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const event = $derived(data.event);
	const locale = $derived(getLocale());
	const date = $derived(eventDate(event.startsAt, locale));
	const layout = $derived(layoutBlocks(event.layout));
	const base = $derived(localizeHref(`/events/${event.slug}`));

	const live = new LiveAvailability(() => `${base}/availability?event=${event.id}`);
	setLive(live);
	// The plan and the open section follow the room: each change arrives on the event's channel.
	onMount(() => live.start(event.id, data.channel));

	const openId = $derived.by(() => {
		const id = page.params.section;
		return layout.some((b) => b.id === id) ? (id ?? null) : null;
	});
	// A section's link opens its picker; the open one's closes it. The pick (`?seats=`,
	// `?zones=`) goes along, so one pick spans sections.
	const sectionHref = (id: string) =>
		id === openId ? `${base}${page.url.search}` : `${base}/${id}${page.url.search}#section`;

	// The buyer's hold, read by the server on every load (C6): it survives a reload or a new tab.
	const hold = $derived(data.hold);
	// The section of its first seat, or of its first zone when it holds only places.
	const holdSection = $derived(
		hold
			? ((hold.seatIds[0] && sectionOf(layout, hold.seatIds[0])) ??
					hold.zones[0]?.zoneId ??
					layout[0]?.id ??
					'')
			: ''
	);
	// As `?zones=` reads them: `pista:2,vip:1`.
	const holdZones = $derived(hold?.zones.map((z) => `${z.zoneId}:${z.quantity}`).join(',') ?? '');
	let expired = $state('');

	// The hold lapsed: the map reads the seats again, the page reads the hold gone, and the
	// seats and places go back to the pick in their section, so holding them again is one tap.
	async function onexpire() {
		if (!hold) return;
		expired = m.hold_expired();
		// Read the seats free before they go back to the pick, or the pick would drop them.
		await live.refresh();
		// A localized path built from the event's base, like the plan's links.
		const back = `${base}/${holdSection}?seats=${hold.seatIds.join(',')}&zones=${holdZones}#section`;
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(back, { refreshAll: true, reset: false, replace: true });
	}

	const limit = $derived(
		!event.limits
			? null
			: 'onePerAccount' in event.limits
				? m.event_limit_per_account()
				: m.event_limit_per_order({ count: event.limits.maxPerOrder })
	);
</script>

<!--
	The show leads (PRODUCT.md): date band, the name, the venue; then what a ticket costs. The
	name is the LCP element and is set in Geist, so the first paint never waits for Anton
	(SPEC.md, phase 1 finding). Anton stays in the section titles.
-->
<article class={hold ? 'pb-40 sm:pb-16' : 'pb-16'}>
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		<time datetime={event.startsAt}>{date}</time>
	</p>
	<header class="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
		<h1 class="text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl">
			{event.name}
		</h1>
		<p class="mt-3 text-lg text-muted">{event.venue.name} · {event.venue.city}</p>
		{#if event.description}
			<!-- The business's own words, line breaks kept; plain text, never markup. -->
			<p class="mt-5 max-w-[60ch] text-lg whitespace-pre-line">{event.description}</p>
		{/if}
		<p class="mt-3 text-sm text-muted">{m.home_sample_notice()}</p>
	</header>

	<section aria-labelledby="room" class="mx-auto mt-10 max-w-3xl px-4 sm:px-6">
		<h2 id="room" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
			{m.plan_title()}
		</h2>
		{#if limit}<p class="mt-2 text-muted">{limit}</p>{/if}
		<p class="mt-1 text-sm text-muted" aria-live="polite">
			{live.failed ? m.map_unavailable() : live.loaded ? m.plan_hint() : m.map_checking()}
		</p>
		<div class="mt-5">
			<VenuePlan
				{layout}
				states={live.states}
				zones={live.zones}
				currency={event.currency}
				{locale}
				{openId}
				hrefFor={sectionHref}
			/>
		</div>
	</section>

	{@render children()}

	{#if hold}
		<HoldBar
			holdId={hold.holdId}
			expiresAt={hold.expiresAt}
			serverNow={hold.serverNow}
			seatIds={hold.seatIds}
			zones={holdZones}
			seats={pickLabels(layout, hold.seatIds, hold.zones).join(', ')}
			total={money(hold.totalCents, hold.currency, locale)}
			releaseAction="{base}/{holdSection}?/release"
			payHref={localizeHref(`/checkout/${hold.holdId}`)}
			onrelease={async () => void (await live.refresh())}
			{onexpire}
		/>
	{/if}
	<!-- Present from the start, so the news that the hold ran out is announced. -->
	<p
		class={expired && !hold ? 'mx-auto mt-8 max-w-6xl px-4 font-semibold sm:px-6' : 'sr-only'}
		role="status"
	>
		{hold ? '' : expired}
	</p>
</article>
