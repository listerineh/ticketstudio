<script lang="ts" module>
	/** What a control inside a Field needs to be labelled and described correctly. */
	export type FieldControl = {
		id: string;
		labelId: string;
		describedby: string | undefined;
		invalid: boolean;
		required: boolean;
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CircleAlert } from '@lucide/svelte';

	let {
		label,
		hint,
		error,
		required = false,
		children
	}: {
		label: string;
		hint?: string;
		/** Names the problem and how to fix it; its presence makes the control invalid. */
		error?: string;
		required?: boolean;
		children: Snippet<[FieldControl]>;
	} = $props();

	const uid = $props.id();
	const id = `${uid}-control`;
	const labelId = `${uid}-label`;
	const hintId = `${uid}-hint`;
	const errorId = `${uid}-error`;

	const describedby = $derived(
		[hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined
	);
</script>

<div class="flex flex-col gap-1.5">
	<label id={labelId} for={id} class="text-sm font-semibold tracking-wide uppercase">
		{label}{#if required}<span aria-hidden="true" class="text-danger"> *</span>{/if}
	</label>
	{#if hint}
		<p id={hintId} class="text-sm text-muted">{hint}</p>
	{/if}
	{@render children({ id, labelId, describedby, invalid: Boolean(error), required })}
	{#if error}
		<p id={errorId} class="flex items-start gap-1.5 text-sm font-medium text-danger">
			<CircleAlert size={18} aria-hidden="true" class="mt-px shrink-0" />
			<span>{error}</span>
		</p>
	{/if}
</div>
