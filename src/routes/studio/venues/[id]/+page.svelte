<script lang="ts">
	// One venue (T3): its details and layouts in the block editor, saved whole with the version
	// it was read at; "changed elsewhere" when someone saved in between.
	import type { Path } from '$app/types';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import VenueForm from '#lib/studio/VenueForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form && 'values' in form ? form.values : undefined);
</script>

<svelte:head>
	<title>{data.venue.name} · {m.venues_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-6">
	<Button href={resolve(localizeHref('/studio/venues') as Path)} variant="ghost"
		>{m.venues_back()}</Button
	>
	<h1
		class="mt-4 mb-1 font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{data.venue.name}
	</h1>
	<p class="mb-8 text-lg text-muted">{data.venue.address}, {data.venue.city}</p>
	{#key data.venue.version}
		<VenueForm
			details={values ?? data.venue}
			layouts={data.venue.layouts}
			coordinates={data.venue.coordinates}
			version={data.venue.version}
			result={form}
			submitLabel={m.venue_save()}
			locale={getLocale()}
			reloadHref={page.url.pathname}
		/>
	{/key}
</div>
