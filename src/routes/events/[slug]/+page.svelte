<script lang="ts">
	// The event page: the layout draws the show and its room; this adds what a shared link
	// needs to preview well, and the Share button (D4; F4 slice d).
	import { page } from '$app/state';
	import { ShareLink } from '#lib/components/share/index.js';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const event = $derived(data.event);
	/** The page's own address, without the query (a section's pick, a hold): what is shared. */
	const address = $derived(new URL(page.url.pathname, page.url.origin).href);
	const share = $derived.by(() => {
		const locale = getLocale();
		const from = m.home_from({ price: money(event.fromCents, event.currency, locale) });
		const date = eventDate(event.startsAt, locale);
		return m.event_share_description({
			date,
			venue: event.venue.name,
			city: event.venue.city,
			from
		});
	});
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

<section aria-labelledby="share" class="mx-auto mt-10 max-w-3xl px-4 sm:px-6">
	<h2 id="share" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
		{m.event_share_title()}
	</h2>
	<p class="mt-2 mb-4 max-w-[60ch] text-muted">{m.event_share_hint()}</p>
	<ShareLink url={address} title={event.name} />
</section>
