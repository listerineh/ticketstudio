<script lang="ts">
	// The footer (desktop pass a4, P4; a5): what this area is and the way to the other one, then
	// the credit, quiet, under a rule. Language and theme live in the header's menu (owner, a5).
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { deLocalizeHref, localizeHref } from '#lib/paraglide/runtime.js';
	import type { ShellLabels } from './labels.js';

	let { notice, shell }: { notice: string; shell: ShellLabels } = $props();

	const here = $derived(deLocalizeHref(page.url.pathname));
	const studio = $derived(here === '/studio' || here.startsWith('/studio/'));
	const link = (path: string) => resolve(localizeHref(path) as Path);
	const onward =
		'inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline';
</script>

<footer class="border-t border-line text-sm">
	<div class="page grid gap-6 py-8">
		<div class="max-w-[60ch]">
			{#if studio}
				<a href={link('/')} class={onward}>{shell.back} <span aria-hidden="true">→</span></a>
			{:else}
				<p class="mb-2 text-muted">{notice}</p>
				<a href={link('/studio')} class={onward}
					>{shell.business} <span aria-hidden="true">→</span></a
				>
			{/if}
		</div>
		<p class="border-t border-line pt-6 text-muted">
			{m.app_name()} · {shell.builtBy}
			<a
				href="https://listerineh.dev"
				rel="author"
				class="font-semibold text-text underline underline-offset-4 hover:text-muted">listerineh</a
			>
			· {shell.poweredBy}
		</p>
	</div>
</footer>
