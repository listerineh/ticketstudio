<script lang="ts">
	// The lockup: talón + wordmark, with the optional "Powered by ticketmesh" endorsement under
	// the name. The wordmark is live text in Anton, so it is the accessible name and translates
	// nothing: the brand name is the same in every language.
	import Mark from './Mark.svelte';

	let {
		size = 'm',
		tone = 'color',
		endorsement,
		hideNameBelow
	}: {
		size?: 's' | 'm' | 'l';
		tone?: 'color' | 'mono';
		/** The endorsement line, translated by the caller (m.powered_by()). */
		endorsement?: string;
		/** Below this viewport width show the mark alone; the name stays for screen readers. */
		hideNameBelow?: 360 | 400;
	} = $props();

	const scale = $derived(
		{
			s: { mark: 24, name: 'text-xl', note: 'text-[0.625rem]' },
			m: { mark: 36, name: 'text-3xl', note: 'text-xs' },
			l: { mark: 64, name: 'text-6xl', note: 'text-base' }
		}[size]
	);
</script>

<span class="inline-flex items-center gap-[0.4em] leading-none {scale.name}">
	<Mark size={scale.mark} {tone} />
	<span class="flex flex-col">
		<span
			class="font-display tracking-wide uppercase {hideNameBelow === 400
				? 'max-[399px]:sr-only'
				: hideNameBelow === 360
					? 'max-[359px]:sr-only'
					: ''}">TicketStudio</span
		>
		{#if endorsement}
			<span class="mt-[0.35em] font-sans font-semibold tracking-normal normal-case {scale.note}"
				>{endorsement}</span
			>
		{/if}
	</span>
</span>
