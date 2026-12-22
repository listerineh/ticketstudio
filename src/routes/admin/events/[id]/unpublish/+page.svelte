<script lang="ts">
	// Unpublish on its own page, for a visitor without JavaScript (decision 6): the dialog's words
	// and its form, with the way back to the event.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import UnpublishForm from '../UnpublishForm.svelte';
	import type { UnpublishFailure } from '../reason.js';

	let { data, form }: PageProps = $props();
	const title = $derived(m.admin_event_unpublish_title({ name: data.event.name }));
</script>

<svelte:head>
	<title>{title} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page max-w-[40rem] pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] break-words uppercase"
	>
		{title}
	</h1>
	<p class="mt-3 text-lg text-muted">{m.admin_event_unpublish_body()}</p>
	<div class="mt-8">
		<UnpublishForm
			id={data.event.id}
			failure={(form ?? undefined) as UnpublishFailure | undefined}
			cancelHref={resolve(localizeHref(`/admin/events/${data.event.id}`) as Href)}
		/>
	</div>
</div>
