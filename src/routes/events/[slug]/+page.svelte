<script lang="ts">
	import { page } from '$app/state';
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
</article>
