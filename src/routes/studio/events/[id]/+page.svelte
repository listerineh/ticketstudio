<script lang="ts">
	// An event's page in the Studio once it is no longer a draft (F3 slice e): its status and a
	// way to the public page buyers see. A draft never renders here: the load sends it on to its
	// first unfinished step. e3 adds the date and venue, tickets left, sharing and the details.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { Badge } from '#lib/components/badge/index.js';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const event = $derived(data.event);
	const link = (path: string) => resolve(localizeHref(path) as Path);
</script>

<svelte:head>
	<title>{event.name} · {m.nav_studio()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-8 pb-16 sm:px-6">
	<a href={link('/studio')} class="text-sm font-semibold underline underline-offset-4"
		>{m.studio_back()}</a
	>
	<div class="flex flex-col items-start gap-3">
		<Badge tone={event.status === 'published' ? 'green' : 'neutral'}>
			{event.status === 'published' ? m.studio_status_published() : m.studio_status_cancelled()}
		</Badge>
		<h1
			class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
		>
			{event.name}
		</h1>
	</div>
	{#if event.status === 'published'}
		<p class="max-w-[60ch] text-lg">{m.studio_event_on_sale()}</p>
		<div>
			<Button href={link(`/events/${event.slug}`)} variant="outline"
				>{m.studio_event_public_page()}</Button
			>
		</div>
	{/if}
</div>
