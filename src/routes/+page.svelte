<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { Ticket } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { CityPicker } from '#lib/components/city-picker/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { NearMe } from '#lib/components/near-me/index.js';
	import { distanceLabel } from '#lib/discovery/near.js';
	import { type CardInk, EventCard } from '#lib/components/event-card/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const inks: CardInk[] = ['hook', 'venue', 'action', 'date'];
	const eventHref = (slug: string) => resolve(localizeHref(`/events/${slug}`) as Path);
	const fromLabel = (price: string) => m.home_from({ price });
	const home = $derived(localizeHref('/'));
	const distance = (metres: number | undefined) =>
		metres === undefined
			? undefined
			: m.near_distance({ distance: distanceLabel(metres, getLocale()) });
</script>

<!--
	The box office's front: the poster hero, then what is on sale. Sample data is labelled once,
	above the list, because every event is sample data while the product is being built.
-->
<div class="pb-16">
	<p
		class="band-inset bg-band-hook py-2.5 text-lg font-bold tracking-wide text-band-text uppercase"
	>
		{m.home_band()}
	</p>
	<h1
		class="band-inset pt-4 pb-2 font-display text-display-xl leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-display-1 uppercase [--band-pad:1rem]"
	>
		{m.app_name()}
	</h1>
	<p class="band-inset bg-band-date py-3 font-display text-display-m text-band-text uppercase">
		{m.home_title()}
	</p>

	<section aria-labelledby="on-sale" class="page mt-10">
		<h2 id="on-sale" class="font-display text-display-m leading-[var(--leading-display)] uppercase">
			{#if data.near}
				{m.near_title()}
			{:else if data.city.name}
				{m.home_on_sale_in({ city: data.city.name })}
			{:else}
				{m.home_on_sale()}
			{/if}
		</h2>
		{#if data.near}
			<div class="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a href={data.near.back.href} class="font-semibold underline underline-offset-4"
					>{data.near.back.name ? m.near_back({ city: data.near.back.name }) : m.near_back_all()}</a
				>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</div>
		{:else}
			<!-- An empty city offers other cities in its own empty state instead (D7). -->
			{#if data.cities.length > 0 && !(data.events?.length === 0 && data.city.name)}
				<div class="mt-4">
					<CityPicker cities={data.cities} current={data.city.key} returnTo={home} />
				</div>
			{/if}
			<div class="mt-4">
				<NearMe city={data.city.key} />
			</div>
		{/if}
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
		{:else if data.events.length === 0 && data.near}
			<div class="mt-4">
				<EmptyState
					icon={Ticket}
					title={m.near_empty_title({ radius: data.near.radiusKm })}
					body={data.near.wider ? m.near_empty_body() : m.near_none_body()}
				>
					{#snippet action()}
						{#if data.near?.wider}
							<Button href={data.near.wider} variant="outline"
								>{m.near_wider({ radius: 100 })}</Button
							>
						{:else}
							<CityPicker
								cities={data.suggestions}
								current={undefined}
								returnTo={home}
								distance={(metres) => distanceLabel(metres, getLocale())}
							/>
						{/if}
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.events.length === 0 && data.city.name}
			<div class="mt-4">
				<EmptyState
					icon={Ticket}
					title={m.home_city_empty_title({ city: data.city.name })}
					body={m.home_city_empty_body()}
				>
					{#snippet action()}
						<CityPicker cities={data.suggestions} current={data.city.key} returnTo={home} />
					{/snippet}
				</EmptyState>
			</div>
		{:else if data.events.length === 0}
			<div class="mt-4">
				<EmptyState icon={Ticket} title={m.home_empty_title()} body={m.home_empty_body()} />
			</div>
		{:else}
			{#if data.near}
				<p class="mt-4 max-w-[65ch] text-muted">
					{m.near_notice({ radius: data.near.radiusKm })}
				</p>
			{/if}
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
								distance={distance('distanceMetres' in event ? event.distanceMetres : undefined)}
							/>
						</div>
					</li>
				{/each}
			</ul>
			{#if data.more}
				<div class="mt-8">
					<Button href={data.more} variant="outline"
						>{data.near ? m.near_more() : m.home_more()}</Button
					>
				</div>
			{/if}
		{/if}
	</section>
</div>
