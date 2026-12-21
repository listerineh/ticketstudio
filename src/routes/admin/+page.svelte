<script lang="ts">
	// The console's home, Businesses (A1, A2). The list and the create form come in task a4.
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.nav_admin()}
	</h1>
	<p class="mt-1 text-lg text-muted">{m.admin_nav_businesses()}</p>
</div>
