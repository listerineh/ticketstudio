<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { Ticket } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { type CardInk, EventCard } from '#lib/components/event-card/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const inks: CardInk[] = ['hook', 'venue', 'action', 'date'];
	const eventHref = (slug: string) => resolve(localizeHref(`/events/${slug}`) as Path);
	const fromLabel = (price: string) => m.home_from({ price });
</script>

<!--
	The box office's front: the poster hero, then what is on sale. Sample data is labelled once,
	above the list, because every event is sample data while the product is being built.
-->
<div class="pb-16">
	<p class="bg-band-hook px-5 py-2.5 text-lg font-bold tracking-wide text-band-text uppercase">
		{m.home_band()}
	</p>
	<h1
		class="px-4 pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-display-1 uppercase"
	>
		{m.app_name()}
	</h1>
	<p class="bg-band-date px-5 py-3 font-display text-display-m text-band-text uppercase">
		{m.home_title()}
	</p>

	<section aria-labelledby="on-sale" class="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
		<h2 id="on-sale" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
			{m.home_on_sale()}
		</h2>
		{#if data.events === null}
			<div class="mt-4">
				<EmptyState title={m.home_error_title()} body={m.home_error_body()}>
					{#snippet action()}
						<Button
							href={resolve(localizeHref('/') as Path)}
							variant="outline"
							data-sveltekit-reload>{m.home_retry()}</Button
						>
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.events.length === 0}
			<div class="mt-4">
				<EmptyState icon={Ticket} title={m.home_empty_title()} body={m.home_empty_body()} />
			</div>
		{:else}
			<p class="mt-2 max-w-[65ch] text-sm text-muted">{m.home_sample_notice()}</p>
			<ul class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each data.events as event, i (event.slug)}
					<li class="flex">
						<div class="flex-1 [&>article]:h-full">
							<EventCard
								{event}
								href={eventHref(event.slug)}
								locale={getLocale()}
								{fromLabel}
								ink={inks[i % inks.length]}
							/>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
