<script lang="ts">
	// Three-way theme switch. A plain form that works without JavaScript (POST /theme, back to the
	// same page); with JavaScript it writes the cookie and swaps <html data-theme> in place.
	import { Monitor, Moon, Sun } from '@lucide/svelte';
	import { page } from '$app/state';
	import { type Theme, themeAttribute, themeCookie } from '#lib/design/theme.js';
	import type { ShellLabels } from './labels.js';

	let { theme: initial, labels }: { theme: Theme; labels: ShellLabels } = $props();

	// Seeded from the server's value, then owned here: choosing a theme changes it locally.
	// svelte-ignore state_referenced_locally
	let theme = $state(initial);

	const options = $derived([
		{ value: 'light', label: labels.light, icon: Sun },
		{ value: 'dark', label: labels.dark, icon: Moon },
		{ value: 'system', label: labels.system, icon: Monitor }
	] as const);

	function choose(event: SubmitEvent) {
		const next = (event.submitter as HTMLButtonElement | null)?.value as Theme | undefined;
		if (!next) return;
		event.preventDefault();
		document.cookie = themeCookie(next);
		document.documentElement.dataset.theme = themeAttribute(next);
		theme = next;
	}
</script>

<form method="POST" action="/theme" onsubmit={choose} class="seg" aria-label={labels.theme}>
	<input type="hidden" name="return" value={page.url.pathname + page.url.search} />
	{#each options as option (option.value)}
		{@const Icon = option.icon}
		<button
			type="submit"
			name="theme"
			value={option.value}
			aria-pressed={theme === option.value}
			aria-label={option.label}
			title={option.label}
		>
			<Icon size={18} aria-hidden="true" />
		</button>
	{/each}
</form>
