<script lang="ts">
	// A new venue (T3): its details and a first layout to shape, created in one post.
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import VenueForm from '#lib/studio/VenueForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form && 'values' in form ? form.values : undefined);
</script>

<svelte:head>
	<title>{m.venue_new_title()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<h1
		class="mb-8 font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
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
