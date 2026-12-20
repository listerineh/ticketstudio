<script lang="ts" module>
	/** What a card shows: the show first, then where, when and from how much. */
	export interface EventSummary {
		slug: string;
		name: string;
		venue: string;
		city: string;
		startsAt: string;
		currency: string;
		fromCents: number;
	}

	export type CardInk = 'hook' | 'date' | 'venue' | 'action';
</script>

<script lang="ts">
	// A small poster: a band with the date, the name in Geist (it is the link), venue and price.
	// The whole card is clickable through the name's stretched link; there is one tab stop.
	import { eventDate, money } from '#lib/format.js';

	let {
		event,
		href,
		locale,
		fromLabel,
		ink = 'hook',
		distance,
		transitionName
	}: {
		event: Omit<EventSummary, 'slug'>;
		/** Already resolved by the caller. */
		href: string;
		locale: string;
		/** "From {price}", translated by the caller. */
		fromLabel: (price: string) => string;
		ink?: CardInk;
		/** How far it is, already worded by the caller ("About 3.2 km away"), in near mode. */
		distance?: string;
		/** The name the event page's title shares, so opening the card grows it into the title. */
		transitionName?: string;
	} = $props();

	const bands: Record<CardInk, string> = {
		hook: 'bg-band-hook',
		date: 'bg-band-date',
		venue: 'bg-band-venue',
		action: 'bg-band-action'
	};
</script>

<article
	class="relative flex flex-col border border-line bg-ground-raised focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-focus"
>
	<p class="px-4 py-2 text-sm font-bold tracking-wide text-band-text uppercase {bands[ink]}">
		<time datetime={event.startsAt}>{eventDate(event.startsAt, locale)}</time>
	</p>
	<div class="flex flex-1 flex-col gap-1 px-4 pt-3 pb-4">
		<h3 class="text-xl leading-tight font-semibold text-balance">
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				{href}
				class="outline-none after:absolute after:inset-0 hover:underline"
				style:view-transition-name={transitionName}>{event.name}</a
			>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</h3>
		<p class="text-muted">{event.venue} · {event.city}</p>
		{#if distance}
			<p class="text-sm font-semibold">{distance}</p>
		{/if}
		<p class="numeric mt-auto pt-3 font-semibold">
			{fromLabel(money(event.fromCents, event.currency, locale))}
		</p>
	</div>
</article>
