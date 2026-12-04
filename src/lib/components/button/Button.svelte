<script lang="ts" module>
	export type ButtonVariant = 'action' | 'band' | 'outline' | 'ghost' | 'onBand';
	export type ButtonInk = 'pink' | 'green' | 'orange';
	export type ButtonSize = 'md' | 'lg';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconComponent } from '../icon.js';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import { LoaderCircle } from '@lucide/svelte';

	type Common = {
		/** `action` is the poster's yellow band: one per screen, the thing the visitor came to do. */
		variant?: ButtonVariant;
		/** Ink of a `band` button. */
		ink?: ButtonInk;
		size?: ButtonSize;
		/** Fill the width of its container, the way a band crosses the poster. */
		full?: boolean;
		/** Busy: the button keeps its size, announces the wait and refuses a second press. */
		loading?: boolean;
		/** An icon component (Lucide), drawn before the label. */
		icon?: IconComponent;
		children: Snippet;
	};

	type Props =
		| (Common & { href: string } & Omit<HTMLAnchorAttributes, 'children'>)
		| (Common & { href?: undefined } & Omit<HTMLButtonAttributes, 'children'>);

	let {
		variant = 'action',
		ink = 'pink',
		size = 'md',
		full = false,
		loading = false,
		icon: Icon,
		children,
		class: className = '',
		...rest
	}: Props = $props();

	const variants: Record<ButtonVariant, string> = {
		action:
			'bg-action text-action-text font-display uppercase tracking-[0.01em] hover:bg-action-hover',
		band: 'text-band-text font-semibold uppercase tracking-wide hover:brightness-110',
		outline:
			'border-[length:var(--border-width)] border-line-strong text-text font-semibold hover:bg-text hover:text-ground',
		ghost: 'text-text font-semibold underline-offset-4 hover:underline',
		/** A secondary action on a band: the band's black lettering, so it reads in both themes. */
		onBand:
			'border-[length:var(--border-width)] border-band-text text-band-text font-semibold hover:bg-band-text hover:text-band-action'
	};
	const inks: Record<ButtonInk, string> = {
		pink: 'bg-band-hook',
		green: 'bg-band-venue',
		orange: 'bg-band-date'
	};
	const sizes: Record<ButtonSize, Record<ButtonVariant, string>> = {
		md: {
			action: 'min-h-12 px-6 text-2xl',
			band: 'min-h-12 px-5 text-base',
			outline: 'min-h-12 px-5 text-base',
			ghost: 'min-h-11 px-2 text-base',
			onBand: 'min-h-11 px-4 text-base'
		},
		lg: {
			action: 'min-h-16 px-8 text-[2rem]',
			band: 'min-h-14 px-6 text-lg',
			outline: 'min-h-14 px-6 text-lg',
			ghost: 'min-h-12 px-3 text-lg',
			onBand: 'min-h-12 px-5 text-lg'
		}
	};

	const classes = $derived(
		[
			'relative inline-flex items-center justify-center gap-2 rounded-none select-none',
			'transition-[background-color,color,filter,translate] duration-[var(--duration-fast)] ease-[var(--ease-out)]',
			'active:translate-y-px disabled:pointer-events-none aria-disabled:pointer-events-none',
			'disabled:opacity-50 aria-disabled:opacity-50',
			variants[variant],
			variant === 'band' ? inks[ink] : '',
			sizes[size][variant],
			full ? 'w-full' : '',
			className
		].join(' ')
	);
</script>

{#snippet content()}
	{#if loading}
		<LoaderCircle
			size={size === 'lg' ? 24 : 20}
			aria-hidden="true"
			class="animate-spin motion-reduce:animate-none"
		/>
	{:else if Icon}
		<Icon size={size === 'lg' ? 24 : 20} aria-hidden="true" />
	{/if}
	<span>{@render children()}</span>
{/snippet}

{#if rest.href !== undefined}
	{@const { href, ...anchor } = rest as HTMLAnchorAttributes}
	<!-- A generic link: callers pass an href they already resolved with resolve(). -->
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a
		{href}
		{...anchor}
		class={classes}
		aria-busy={loading || undefined}
		aria-disabled={loading || undefined}
		tabindex={loading ? -1 : anchor.tabindex}
	>
		{@render content()}
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{:else}
	{@const button = rest as HTMLButtonAttributes}
	<button
		type="button"
		{...button}
		class={classes}
		disabled={button.disabled || loading}
		aria-busy={loading || undefined}
	>
		{@render content()}
	</button>
{/if}
