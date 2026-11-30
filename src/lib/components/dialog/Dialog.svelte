<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Dialog } from 'bits-ui';
	import { X } from '@lucide/svelte';

	let {
		open = $bindable(false),
		title,
		description,
		side = 'center',
		closeLabel,
		trigger,
		children,
		footer
	}: {
		open?: boolean;
		title: string;
		description?: string;
		/** `center` is a dialog; `bottom` is a sheet that rises from the bottom edge, for phones. */
		side?: 'center' | 'bottom';
		/** Accessible name of the close button, translated by the caller. */
		closeLabel: string;
		/** The control that opens it; receives the props Bits UI needs on it. */
		trigger?: Snippet<[Record<string, unknown>]>;
		children?: Snippet;
		footer?: Snippet;
	} = $props();

	const placement = $derived(
		side === 'bottom'
			? 'inset-x-0 bottom-0 max-h-[85dvh] border-t-[length:var(--border-width)] sheet'
			: 'top-1/2 left-1/2 w-[min(32rem,calc(100vw-2rem))] max-h-[85dvh] -translate-x-1/2 -translate-y-1/2 border-[length:var(--border-width)] dialog'
	);
</script>

<!-- Bits UI traps focus, restores it to the trigger on close, and closes on Escape. -->
<Dialog.Root bind:open>
	{#if trigger}
		<Dialog.Trigger>
			{#snippet child({ props })}{@render trigger(props)}{/snippet}
		</Dialog.Trigger>
	{/if}
	<Dialog.Portal>
		<Dialog.Overlay class="backdrop-fade fixed inset-0 z-50 bg-ink-black/70" />
		<Dialog.Content
			class="fixed z-50 flex flex-col overflow-y-auto border-line-strong bg-ground-raised text-text {placement}"
		>
			<header class="flex items-start justify-between gap-4 px-5 pt-5">
				<div>
					<Dialog.Title
						class="font-display text-display-m leading-[var(--leading-display)] uppercase"
					>
						{title}
					</Dialog.Title>
					{#if description}
						<Dialog.Description class="mt-2 text-muted">{description}</Dialog.Description>
					{/if}
				</div>
				<Dialog.Close
					class="-m-2 flex h-11 w-11 shrink-0 items-center justify-center"
					aria-label={closeLabel}
				>
					<X size={22} aria-hidden="true" />
				</Dialog.Close>
			</header>
			{#if children}<div class="px-5 py-4">{@render children()}</div>{/if}
			{#if footer}<footer class="mt-auto flex flex-col gap-2 px-5 pb-5">
					{@render footer()}
				</footer>{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	/* One authored motion: the sheet rises, the dialog settles; both ease out and stop for reduced motion. */
	:global(.sheet[data-state='open']) {
		animation: rise var(--duration-slow) var(--ease-out);
	}
	:global(.dialog[data-state='open']) {
		animation: settle var(--duration-base) var(--ease-out);
	}
	:global(.backdrop-fade[data-state='open']) {
		animation: fade var(--duration-base) var(--ease-out);
	}
	@keyframes rise {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes settle {
		from {
			opacity: 0;
			transform: translate(-50%, calc(-50% + 12px));
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
</style>
