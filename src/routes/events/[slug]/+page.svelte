<script lang="ts">
	// The event page: the layout draws the show and its room; this adds what a shared link
	// needs to preview well.
	import { page } from '$app/state';
	import { eventDate, money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const event = $derived(data.event);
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
