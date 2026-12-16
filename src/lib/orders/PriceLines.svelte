<script lang="ts">
	// The price as ticketmesh set it (F5 slice c, C18): the subtotal, the code's discount and the
	// total, on checkout and on the order. With no code it is the total alone, as before.
	import { money } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';

	interface Props {
		subtotalCents: number;
		discountCents: number;
		totalCents: number;
		currency: string;
		referral: { label: string; capReached?: boolean } | null;
	}
	let { subtotalCents, discountCents, totalCents, currency, referral }: Props = $props();

	const locale = $derived(getLocale());
	const format = (cents: number) => money(cents, currency, locale);
</script>

{#if referral}
	<dl class="numeric grid grid-cols-[1fr_auto] gap-x-6 gap-y-1">
		<dt>{m.price_subtotal()}</dt>
		<dd class="text-right tabular-nums">{format(subtotalCents)}</dd>
		{#if discountCents > 0}
			<dt>{m.price_discount({ label: referral.label })}</dt>
			<dd class="text-right font-semibold tabular-nums" data-discount>
				−{format(discountCents)}
			</dd>
		{/if}
		<dt class="mt-1 border-t border-line pt-1 text-lg font-bold">{m.price_total()}</dt>
		<dd
			class="mt-1 border-t border-line pt-1 text-right text-2xl font-bold tabular-nums"
			data-total
		>
			{format(totalCents)}
		</dd>
	</dl>
	{#if referral.capReached}
		<p class="mt-2 text-sm text-muted">{m.price_cap_reached({ label: referral.label })}</p>
	{/if}
{:else}
	<p class="numeric text-2xl font-bold" data-total>{format(totalCents)}</p>
{/if}
