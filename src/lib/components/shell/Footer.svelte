<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { Theme } from '#lib/design/theme.js';
	import LanguageLinks from './LanguageLinks.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';

	let { theme }: { theme: Theme } = $props();
</script>

<footer class="border-t border-line">
	<div
		class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-6 text-sm sm:px-6"
	>
		<p>
			{m.app_name()} · {m.built_by()}
			<a
				href="https://listerineh.dev"
				rel="author"
				class="font-semibold underline underline-offset-4 hover:text-muted">listerineh</a
			>
			· {m.powered_by()}
		</p>
		<div class="flex flex-wrap items-center gap-x-8 gap-y-3">
			<nav aria-label={m.language_label()}><LanguageLinks /></nav>
			<ThemeSwitch {theme} />
		</div>
	</div>
</footer>
