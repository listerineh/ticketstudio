<script lang="ts">
	// The show and its room, shared by the event page and each section's seat picker: the
	// date band, the name, the venue, then the plan with live availability. The picker
	// (map, pick, hold) is its own route, so a shared event link loads none of it.
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Href } from '#lib/href.js';
	import { Button } from '#lib/components/button/index.js';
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
	// Strings, so a refresh with the same event does not start again; a cancelled event has no room.
	const following = $derived(data.cancelled ? '' : event.id);
	const channel = $derived(data.channel);
	$effect(() => {
		const [id, url] = [following, channel];
		if (id) return untrack(() => live.start(id, url));
	});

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
{#snippet facts()}
	<div class="border-t-2 border-line-strong pt-4">
		<p class="numeric text-2xl font-bold">
			{m.home_from({ price: money(event.fromCents, event.currency, locale) })}
		</p>
		{#if limit}<p class="mt-1 text-muted">{limit}</p>{/if}
	</div>
{/snippet}

<article class={hold ? 'pb-40 sm:pb-16' : 'pb-16'}>
	<p
		class="band-inset bg-band-hook py-2.5 text-lg font-bold tracking-wide text-band-text uppercase"
	>
		<time datetime={event.startsAt}>{date}</time>
	</p>
	<header class="page pt-5">
		<!-- The card's name on the home page grows into this title (desktop pass B4). -->
		<h1
			class="text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl"
			style:view-transition-name="event-{event.slug}"
		>
			{event.name}
		</h1>
		<p class="mt-3 text-lg text-muted">{event.venue.name} · {event.venue.city}</p>
		{#if data.cancelled}
			{@const off = data.cancelled}
			<section aria-labelledby="cancelled" class="mt-8 border-y-2 border-line-strong py-6">
				<h2
					id="cancelled"
					class="font-display text-display-m leading-[var(--leading-display)] uppercase"
				>
					{off.title}
				</h2>
				<p class="mt-3 max-w-[60ch] text-lg break-words whitespace-pre-line" data-reason>
					<span class="font-semibold">{off.why}</span>
					{off.reason}
				</p>
				<p class="mt-3 max-w-[60ch] text-muted">{off.body}</p>
				<div class="mt-6 flex flex-wrap gap-3">
					<Button href={resolve(localizeHref('/') as Href)}>{off.home}</Button>
					<Button href={resolve(localizeHref('/orders') as Href)} variant="outline"
						>{off.tickets}</Button
					>
				</div>
			</section>
		{:else if event.description}
			<!-- The business's own words, line breaks kept; plain text, never markup. -->
			<p class="mt-5 max-w-[60ch] text-lg whitespace-pre-line">{event.description}</p>
		{/if}
		<p class="mt-3 text-sm text-muted">{m.home_sample_notice()}</p>
	</header>

	<!--
		From 1024 px (desktop pass B2): on the event page the room beside what a buyer weighs, the
		price and the limit, then Share, a column that stays in view while the plan scrolls. On a
		section's page the seat map leads and beside it the pick, the price and the limit, then the
		room as the locator (`.picker`; the section page's two parts are its items).
		On a phone, one column in the same order as before.
	-->
	{#if data.cancelled}
		<!-- Only the page's head: what it is called and how its link previews. -->
		{@render children()}
	{:else}
		<div class={['page mt-10', page.params.section ? 'picker' : 'split']}>
			<section aria-labelledby="room" class="picker-plan min-w-0">
				<h2
					id="room"
					class="font-display text-display-m leading-[var(--leading-display)] uppercase"
				>
					{m.plan_title()}
				</h2>
				<p class="mt-2 text-sm text-muted" aria-live="polite">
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
			{#if page.params.section}
				<div class="picker-facts">{@render facts()}</div>
				{@render children()}
			{:else}
				<div class="split-aside flex flex-col gap-10">
					{@render facts()}
					{@render children()}
				</div>
			{/if}
		</div>
	{/if}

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
	<p class={expired && !hold ? 'page mt-8 font-semibold' : 'sr-only'} role="status">
		{hold ? '' : expired}
	</p>
</article>
