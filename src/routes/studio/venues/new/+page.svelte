<script lang="ts">
	// A new venue (T3): its details and a first layout to shape, created in one post.
	import type { Path } from '$app/types';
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
	<title>{m.venue_new_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-6">
	<Button href={resolve(localizeHref('/studio/venues') as Path)} variant="ghost"
		>{m.venues_back()}</Button
	>
	<h1
		class="mt-4 mb-8 font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.venue_new_title()}
	</h1>
	<VenueForm
		details={values ?? { name: '', address: '', city: '' }}
		layouts={data.layouts}
		version={null}
		result={form}
		submitLabel={m.venue_create()}
		locale={getLocale()}
	/>
</div>
