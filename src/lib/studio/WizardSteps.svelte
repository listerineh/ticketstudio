<script lang="ts">
	// The wizard's step list (T5): every step is a link, the current one says so (aria-current),
	// and each one says whether it is done in words and with a mark, never by colour alone.
	import type { Href } from '#lib/href.js';
	import { resolve } from '$app/paths';
	import { Check } from '@lucide/svelte';
	import type { EventDraft } from '#lib/api/schemas.js';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { WIZARD_STEPS, type WizardStep, stepDone } from './wizard.js';
	import { stepName } from './step-names.js';

	let { draft, current }: { draft: EventDraft | null; current: WizardStep } = $props();

	const href = (step: WizardStep) =>
		draft ? resolve(localizeHref(`/studio/events/${draft.id}/edit/${step}`) as Href) : undefined;
</script>

<nav aria-label={m.wizard_steps()}>
	<ol class="flex flex-col gap-1">
		{#each WIZARD_STEPS as step, i (step)}
			{@const done = draft ? stepDone(draft, step) : false}
			{@const here = step === current}
			{@const link = href(step)}
			<li>
				<svelte:element
					this={link && !here ? 'a' : 'span'}
					href={link && !here ? link : undefined}
					aria-current={here ? 'step' : undefined}
					class="flex min-h-12 items-center gap-3 border-l-4 px-3 py-2
						{here ? 'border-text font-semibold' : 'border-transparent'}
						{link && !here ? 'underline-offset-4 hover:border-line-strong hover:underline' : ''}
						{!link && !here ? 'text-muted' : ''}"
				>
					<span
						aria-hidden="true"
						class="numeric grid size-7 shrink-0 place-items-center border-[length:var(--border-width)] text-sm font-bold
							{done ? 'border-text bg-text text-ground' : 'border-line'}"
					>
						{#if done}<Check size={16} strokeWidth={3} />{:else}{i + 1}{/if}
					</span>
					<span class="flex flex-col">
						<span>{stepName(step)}</span>
						{#if step !== 'review'}
							<span class="text-sm text-muted"
								>{done ? m.wizard_step_done() : m.wizard_step_todo()}</span
							>
						{/if}
					</span>
				</svelte:element>
			</li>
		{/each}
	</ol>
</nav>
