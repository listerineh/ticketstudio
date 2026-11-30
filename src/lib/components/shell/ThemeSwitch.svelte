<script lang="ts">
	// Three-way theme switch. A plain form that works without JavaScript (POST /theme, back to the
	// same page); with JavaScript it writes the cookie and swaps <html data-theme> in place.
	import { Monitor, Moon, Sun } from '@lucide/svelte';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { type Theme, themeAttribute, themeCookie } from '#lib/design/theme.js';

	let { theme: initial }: { theme: Theme } = $props();

	// Seeded from the server's value, then owned here: choosing a theme changes it locally.
	// svelte-ignore state_referenced_locally
	let theme = $state(initial);

	const options = [
		{ value: 'light', label: m.theme_light, icon: Sun },
		{ value: 'dark', label: m.theme_dark, icon: Moon },
		{ value: 'system', label: m.theme_system, icon: Monitor }
	] as const;

	function choose(event: SubmitEvent) {
		const next = (event.submitter as HTMLButtonElement | null)?.value as Theme | undefined;
		if (!next) return;
		event.preventDefault();
		document.cookie = themeCookie(next);
		document.documentElement.dataset.theme = themeAttribute(next);
		theme = next;
	}
</script>

<form method="POST" action="/theme" onsubmit={choose} class="flex" aria-label={m.theme_label()}>
	<input type="hidden" name="return" value={page.url.pathname + page.url.search} />
	{#each options as option (option.value)}
		{@const Icon = option.icon}
		<button
			type="submit"
			name="theme"
			value={option.value}
			aria-pressed={theme === option.value}
			aria-label={option.label()}
			title={option.label()}
			class="flex h-11 w-11 items-center justify-center border border-line text-muted transition-colors duration-[var(--duration-fast)] not-first:-ml-px hover:text-text aria-pressed:z-10 aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-ground"
		>
			<Icon size={18} aria-hidden="true" />
		</button>
	{/each}
</form>
