<script lang="ts">
	// The Studio's block editor (T3, F3 task c4): the blocks on the left, the chosen block's form in
	// the middle, and what the buyer will see on the right, drawn by the box office's own VenuePlan
	// and SeatMap from the edited layout. Every change goes through `#lib/studio/layout.js`, so the
	// rules live in one tested place and `layout` is always plain data the page can save.
	// Reordering has buttons and keys (Alt + Up/Down), never drag only; each move is announced.
	import { onMount, tick } from 'svelte';
	import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/svelte';
	import type { VenueLayout } from '#lib/api/schemas.js';
	import { Button } from '#lib/components/button/index.js';
	import Field from '#lib/components/field/Field.svelte';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { SeatMap, VenuePlan, layoutBlocks } from '#lib/components/seat-map/index.js';
	import type { SeatedLayout } from '#lib/components/seat-map/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import * as edit from '#lib/studio/layout.js';
	import type { LayoutIssueCode } from '#lib/studio/layout.js';

	let {
		layout = $bindable(),
		locale,
		previewDelayMs = 80
	}: {
		/** The saved layout being edited (C10): blocks without prices. */
		layout: VenueLayout;
		locale: string;
		/**
		 * The preview follows the form after this pause, off the frame that answers the key, so
		 * typing stays quick on a 2,000-seat room (INP ≤ 200 ms).
		 */
		previewDelayMs?: number;
	} = $props();

	const uid = $props.id();
	let selectedId = $state<string | null>(layout.blocks[0]?.id ?? null);
	const selected = $derived(layout.blocks.find((b) => b.id === selectedId) ?? null);
	const selectedIndex = $derived(layout.blocks.findIndex((b) => b.id === selectedId));
	let announcement = $state('');
	// The add buttons arrive in the server's HTML but act only once the page runs: until then
	// they are disabled, so a quick tap on a slow phone is not silently lost.
	let ready = $state(false);
	onMount(() => (ready = true));
	let list: HTMLOListElement | undefined = $state();

	const issueText: Record<LayoutIssueCode, () => string> = {
		no_blocks: m.be_issue_no_blocks,
		too_many_blocks: m.be_issue_too_many_blocks,
		name_required: m.be_issue_name_required,
		name_too_long: m.be_issue_name_too_long,
		name_taken: m.be_issue_name_taken,
		id_taken: m.be_issue_id_taken,
		rows_range: m.be_issue_rows_range,
		seats_range: m.be_issue_seats_range,
		capacity_range: m.be_issue_capacity_range,
		row_label_taken: m.be_issue_row_label_taken,
		aisle_after_last: m.be_issue_aisle_after_last,
		removed_outside: m.be_issue_removed_outside,
		row_empty: m.be_issue_row_empty
	};
	const issues = $derived(new Map(edit.validateLayout(layout).map((i) => [i.path, i.code])));
	const issueAt = (path: string) => {
		const code = issues.get(path);
		return code ? issueText[code]() : undefined;
	};
	const blockHasIssue = (index: number) =>
		[...issues.keys()].some((p) => p === `blocks.${index}` || p.startsWith(`blocks.${index}.`));

	// The preview trails the form by a beat (see `previewDelayMs`).
	let preview = $state.raw(layout);
	$effect(() => {
		const next = layout;
		const timer = setTimeout(() => (preview = next), previewDelayMs);
		return () => clearTimeout(timer);
	});
	const plan = $derived(layoutBlocks(preview.blocks));
	const seatedPreview = $derived(
		plan.find((b): b is SeatedLayout => b.kind === 'seated' && b.id === selectedId) ?? null
	);
	// The buyer's map with every seat on sale: what the room looks like before anyone buys.
	const allAvailable = $derived(
		new Map(seatedPreview?.rows.flatMap((r) => r.seats.map((s) => [s.id, 'available'] as const)))
	);

	async function focusBlock(id: string) {
		await tick();
		list?.querySelector<HTMLButtonElement>(`[data-block="${id}"]`)?.focus();
	}

	function move(id: string, direction: 'up' | 'down') {
		const next = edit.moveBlock(layout, id, direction);
		if (next === layout) return;
		layout = next;
		const position = next.blocks.findIndex((b) => b.id === id) + 1;
		const name = next.blocks[position - 1].name;
		announcement = m.be_moved({ name, position, total: next.blocks.length });
		void focusBlock(id);
	}

	function remove(id: string) {
		const index = layout.blocks.findIndex((b) => b.id === id);
		const name = layout.blocks[index]?.name ?? '';
		layout = edit.removeBlock(layout, id);
		announcement = m.be_removed({ name });
		const neighbour = layout.blocks[Math.min(index, layout.blocks.length - 1)];
		selectedId = neighbour?.id ?? null;
		if (neighbour) void focusBlock(neighbour.id);
	}

	function add(kind: 'seated' | 'standing') {
		const before = new Set(layout.blocks.map((b) => b.id));
		layout =
			kind === 'seated'
				? edit.addSeated(layout, m.be_new_seated())
				: edit.addStanding(layout, m.be_new_standing());
		const added = layout.blocks.find((b) => !before.has(b.id));
		if (!added) return;
		selectedId = added.id;
		announcement = m.be_added({ name: added.name });
		void focusBlock(added.id);
	}

	function onListKey(event: KeyboardEvent, id: string) {
		if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
		event.preventDefault();
		move(id, event.key === 'ArrowUp' ? 'up' : 'down');
	}

	/** A whole number typed in a field, or null while it is not one yet. */
	const whole = (text: string) => (/^\s*\d+\s*$/.test(text) ? Number(text) : null);

	const sizeText = (b: VenueLayout['blocks'][number]) =>
		b.kind === 'seated'
			? m.be_size_seated({ rows: b.rows.length, seats: edit.placesOf(b) })
			: m.be_size_standing({ count: b.capacity });
</script>

<div class="grid gap-8 lg:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)_minmax(0,1.2fr)]">
	<!-- The blocks, in the order the plan shows them. -->
	<section aria-labelledby="{uid}-blocks" class="flex flex-col gap-4">
		<h2 id="{uid}-blocks" class="font-display text-2xl uppercase">{m.be_blocks()}</h2>
		{#if layout.blocks.length === 0}
			<p class="text-muted">{m.be_empty()}</p>
		{:else}
			<p id="{uid}-keys" class="text-sm text-muted">{m.be_keys_hint()}</p>
			<ol bind:this={list} aria-labelledby="{uid}-blocks" class="flex flex-col gap-2">
				{#each layout.blocks as block, i (block.id)}
					{@const isSelected = block.id === selectedId}
					<li
						class="flex items-stretch border-[length:var(--border-width)]
							{isSelected ? 'border-text' : 'border-line'}"
					>
						<button
							type="button"
							data-block={block.id}
							aria-pressed={isSelected}
							aria-describedby="{uid}-keys"
							class="flex min-h-12 flex-1 flex-col items-start justify-center px-3 py-2 text-left
								{isSelected ? 'bg-text text-ground' : 'hover:bg-ground-raised'}"
							onclick={() => (selectedId = block.id)}
							onkeydown={(e) => onListKey(e, block.id)}
						>
							<span class="font-semibold">{block.name || '—'}</span>
							<span class="text-sm {isSelected ? '' : 'text-muted'}">
								{block.kind === 'seated' ? m.plan_seated() : m.plan_standing()} · {sizeText(block)}
							</span>
							{#if blockHasIssue(i)}
								<span class="text-sm font-semibold {isSelected ? '' : 'text-danger'}"
									>{m.be_needs_fix()}</span
								>
							{/if}
						</button>
						<div class="flex flex-col border-l-[length:var(--border-width)] border-line">
							<button
								type="button"
								class="grid size-8 flex-1 place-items-center aria-disabled:opacity-40"
								aria-label={m.be_move_up({ name: block.name })}
								aria-disabled={i === 0}
								onclick={() => move(block.id, 'up')}
								><ArrowUp size={16} aria-hidden="true" /></button
							>
							<button
								type="button"
								class="grid size-8 flex-1 place-items-center aria-disabled:opacity-40"
								aria-label={m.be_move_down({ name: block.name })}
								aria-disabled={i === layout.blocks.length - 1}
								onclick={() => move(block.id, 'down')}
								><ArrowDown size={16} aria-hidden="true" /></button
							>
						</div>
						<button
							type="button"
							class="grid w-10 place-items-center border-l-[length:var(--border-width)] border-line hover:text-danger"
							aria-label={m.be_remove({ name: block.name })}
							onclick={() => remove(block.id)}><Trash2 size={18} aria-hidden="true" /></button
						>
					</li>
				{/each}
			</ol>
		{/if}
		{#if issueAt('blocks')}<p class="text-sm font-semibold text-danger">{issueAt('blocks')}</p>{/if}
		<div class="flex flex-col gap-2">
			<Button variant="outline" icon={Plus} disabled={!ready} onclick={() => add('seated')}
				>{m.be_add_seated()}</Button
			>
			<Button variant="outline" icon={Plus} disabled={!ready} onclick={() => add('standing')}
				>{m.be_add_standing()}</Button
			>
		</div>
		<p class="text-sm text-muted">{m.be_total({ count: edit.capacityOf(layout) })}</p>
		<p class="sr-only" role="status" aria-live="polite">{announcement}</p>
	</section>

	<!-- The chosen block. -->
	<section aria-label={selected?.name || m.be_blocks()} class="flex flex-col gap-5">
		{#if selected}
			{@const id = selected.id}
			{@const at = `blocks.${selectedIndex}`}
			<Field label={m.be_name()} error={issueAt(`${at}.name`)} required>
				{#snippet children(control)}
					<TextInput
						{control}
						value={selected.name}
						maxlength={edit.LIMITS.name}
						autocomplete="off"
						oninput={(e) => (layout = edit.renameBlock(layout, id, e.currentTarget.value))}
					/>
				{/snippet}
			</Field>
			{#if selected.kind === 'standing'}
				<Field
					label={m.be_capacity()}
					hint={m.be_capacity_hint()}
					error={issueAt(`${at}.capacity`)}
				>
					{#snippet children(control)}
						<TextInput
							{control}
							value={String(selected.capacity)}
							inputmode="numeric"
							autocomplete="off"
							onchange={(e) => {
								const n = whole(e.currentTarget.value);
								if (n !== null) layout = edit.setCapacity(layout, id, n);
								const b = layout.blocks.find((x) => x.id === id);
								e.currentTarget.value = b?.kind === 'standing' ? String(b.capacity) : '';
							}}
						/>
					{/snippet}
				</Field>
			{:else}
				<div class="grid gap-4 sm:grid-cols-2">
					<Field label={m.be_rows()} error={issueAt(`${at}.rows`)}>
						{#snippet children(control)}
							<TextInput
								{control}
								value={String(selected.rows.length)}
								inputmode="numeric"
								autocomplete="off"
								onchange={(e) => {
									const n = whole(e.currentTarget.value);
									if (n !== null) layout = edit.setRowCount(layout, id, n);
									const b = layout.blocks.find((x) => x.id === id);
									e.currentTarget.value = b?.kind === 'seated' ? String(b.rows.length) : '';
								}}
							/>
						{/snippet}
					</Field>
					<Field label={m.be_seats_per_row()} hint={m.be_seats_hint()}>
						{#snippet children(control)}
							<TextInput
								{control}
								value={selected.rows.every((r) => r.seats === selected.rows[0].seats)
									? String(selected.rows[0].seats)
									: ''}
								inputmode="numeric"
								autocomplete="off"
								onchange={(e) => {
									const n = whole(e.currentTarget.value);
									if (n !== null) layout = edit.setSeats(layout, id, 'all', n);
								}}
							/>
						{/snippet}
					</Field>
				</div>
				<section aria-labelledby="{uid}-rows" class="flex flex-col gap-2">
					<h3 id="{uid}-rows" class="font-semibold tracking-wide uppercase">{m.be_row_by_row()}</h3>
					<ul class="flex flex-col">
						{#each selected.rows as row, j (j)}
							{@const rowAt = `${at}.rows.${j}`}
							{@const rowIssue =
								issueAt(`${rowAt}.label`) ??
								issueAt(`${rowAt}.seats`) ??
								issueAt(`${rowAt}.gaps`) ??
								issueAt(`${rowAt}.removed`)}
							<li class="border-b-[length:var(--border-width)] border-line">
								<details open={Boolean(rowIssue)}>
									<summary class="flex min-h-12 cursor-pointer items-center gap-2 py-2">
										<span>{m.be_row_summary({ row: row.label, seats: row.seats })}</span>
										{#if rowIssue}<span class="text-sm font-semibold text-danger"
												>{m.be_needs_fix()}</span
											>{/if}
									</summary>
									<div class="grid gap-3 pb-4 sm:grid-cols-2">
										<Field
											label={m.be_row_label({ row: row.label })}
											error={issueAt(`${rowAt}.label`)}
										>
											{#snippet children(control)}
												<TextInput
													{control}
													value={row.label}
													maxlength={8}
													autocomplete="off"
													onchange={(e) =>
														(layout = edit.setRowLabel(layout, id, j, e.currentTarget.value))}
												/>
											{/snippet}
										</Field>
										<Field
											label={m.be_row_seats({ row: row.label })}
											error={issueAt(`${rowAt}.seats`)}
										>
											{#snippet children(control)}
												<TextInput
													{control}
													value={String(row.seats)}
													inputmode="numeric"
													autocomplete="off"
													onchange={(e) => {
														const n = whole(e.currentTarget.value);
														if (n !== null) layout = edit.setSeats(layout, id, j, n);
													}}
												/>
											{/snippet}
										</Field>
										<Field
											label={m.be_row_aisles({ row: row.label })}
											hint={m.be_row_aisles_hint()}
											error={issueAt(`${rowAt}.gaps`)}
										>
											{#snippet children(control)}
												<TextInput
													{control}
													value={(row.gaps ?? []).join(', ')}
													autocomplete="off"
													onchange={(e) =>
														(layout = edit.setAisles(
															layout,
															id,
															j,
															edit.numbersIn(e.currentTarget.value)
														))}
												/>
											{/snippet}
										</Field>
										<Field
											label={m.be_row_removed({ row: row.label })}
											hint={m.be_row_removed_hint()}
											error={issueAt(`${rowAt}.removed`)}
										>
											{#snippet children(control)}
												<TextInput
													{control}
													value={(row.removed ?? []).join(', ')}
													autocomplete="off"
													onchange={(e) =>
														(layout = edit.setRemoved(
															layout,
															id,
															j,
															edit.numbersIn(e.currentTarget.value)
														))}
												/>
											{/snippet}
										</Field>
									</div>
								</details>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
	</section>

	<!-- What the buyer will see: the box office's own plan and seat map. -->
	<section aria-labelledby="{uid}-preview" class="flex min-w-0 flex-col gap-4">
		<h2 id="{uid}-preview" class="font-display text-2xl uppercase">{m.be_preview()}</h2>
		{#if plan.length}
			<VenuePlan
				layout={plan}
				states={null}
				zones={null}
				currency="USD"
				{locale}
				openId={selectedId}
				onselect={(id) => (selectedId = id)}
			/>
		{/if}
		{#if seatedPreview}
			<SeatMap layout={seatedPreview} states={allAvailable} currency="USD" {locale} />
		{/if}
	</section>
</div>
