<script lang="ts">
	// "Create an event": a placeholder until slice (d) builds the wizard. The Studio layout
	// already refused anyone who is not a business member or an admin.
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/button/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
</script>

<svelte:head>
	<title>{m.studio_create()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.studio_create()}
	</h1>
	<p class="mt-4 max-w-[60ch] text-lg text-pretty text-muted">{m.studio_new_soon()}</p>
	<div class="mt-6">
		<Button href={resolve(localizeHref('/studio') as Path)} variant="outline">
			{m.studio_back()}
		</Button>
	</div>
</div>
