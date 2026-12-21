<script lang="ts">
	// The console's home, Businesses (F6 slice a, A1 and A2): every business, the newest first,
	// beside the form for a new one (`.split`, as the referral codes). "Show more" is a plain link
	// with identity's cursor, and the form posts without JavaScript too.
	import type { Href } from '#lib/href.js';
	import { type SubmitFunction, enhance } from '$app/forms';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Store } from '@lucide/svelte';
	import { Button } from '#lib/components/button/index.js';
	import { EmptyState } from '#lib/components/empty-state/index.js';
	import { Field } from '#lib/components/field/index.js';
	import { PasswordInput } from '#lib/components/password-input/index.js';
	import { TextInput } from '#lib/components/text-input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';
	import type { BusinessField } from './+page.server';

	let { data, form }: PageProps = $props();

	const link = (path: string) => resolve(localizeHref(path) as Href);
	const date = (iso: string) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(new Date(iso));

	// What was typed comes back after a refused post, the password never.
	const typed = $derived(form && 'values' in form ? form.values : undefined);
	const fields = $derived<BusinessField[]>(
		form && 'fields' in form && form.fields ? form.fields : []
	);
	const wrong = (f: BusinessField) => fields.includes(f);
	const failure = $derived(form && 'failure' in form ? form.failure : undefined);
	const created = $derived(form && 'created' in form ? form.created : undefined);

	let busy = $state(false);
	const create: SubmitFunction = () => {
		busy = true;
		return async ({ result, update }) => {
			await update({ reset: result.type === 'success' });
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>{m.admin_nav_businesses()} · {m.nav_admin()} · {m.app_name()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page pt-8 pb-16">
	<h1
		class="font-display text-display-l leading-[var(--leading-display)] tracking-[var(--tracking-display)] uppercase"
	>
		{m.admin_nav_businesses()}
	</h1>
	<p class="mt-1 text-lg text-muted">{m.admin_businesses_lead()}</p>

	<div class="split mt-8">
		<section aria-labelledby="businesses" class="flex min-w-0 flex-col gap-4">
			<h2 id="businesses" class="sr-only">{m.admin_nav_businesses()}</h2>
			{#if data.businesses === null}
				<div class="max-w-[39rem]">
					<EmptyState title={m.admin_businesses_error_title()} body={m.studio_error_body()}>
						{#snippet action()}
							<Button
								href={resolve((page.url.pathname + page.url.search) as Href)}
								variant="outline">{m.studio_retry()}</Button
							>
						{/snippet}
					</EmptyState>
				</div>
			{:else if data.businesses.length === 0 && !data.more}
				<div class="max-w-[39rem]">
					<EmptyState
						icon={Store}
						title={m.admin_businesses_empty_title()}
						body={m.admin_businesses_empty_body()}
					/>
				</div>
			{:else}
				<!-- From 1024 px a table (desktop pass C1); below it, one card per business. -->
				<div class="table-wrap hidden lg:block">
					<table class="table" aria-labelledby="businesses">
						<thead>
							<tr>
								<th scope="col">{m.admin_col_business()}</th>
								<th scope="col">{m.admin_col_member()}</th>
								<th scope="col">{m.admin_col_created()}</th>
							</tr>
						</thead>
						<tbody>
							{#each data.businesses as b (b.id)}
								<tr data-business={b.id}>
									<th scope="row" class="font-bold">{b.name}</th>
									<td class="break-all">{b.email}</td>
									<td class="whitespace-nowrap">{date(b.createdAt)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<ul class="border-t-2 border-line-strong lg:hidden" aria-labelledby="businesses">
					{#each data.businesses as b (b.id)}
						<li data-business={b.id} class="border-b border-line py-4">
							<h3 class="text-lg font-bold">{b.name}</h3>
							<p class="text-sm break-all text-muted">{m.admin_row_member({ email: b.email })}</p>
							<p class="text-sm text-muted">{m.admin_row_created({ date: date(b.createdAt) })}</p>
						</li>
					{/each}
				</ul>
				{#if data.nextCursor || data.more}
					<nav aria-label={m.admin_nav_businesses()} class="mt-2 flex flex-wrap gap-4">
						{#if data.more}
							<Button href={link('/admin')} variant="ghost">{m.admin_first()}</Button>
						{/if}
						{#if data.nextCursor}
							<Button
								href={resolve(
									(localizeHref('/admin') +
										`?cursor=${encodeURIComponent(data.nextCursor)}`) as Href
								)}
								variant="outline">{m.admin_more()}</Button
							>
						{/if}
					</nav>
				{/if}
			{/if}
		</section>

		<section aria-labelledby="business-new" class="flex max-w-[40rem] flex-col gap-6">
			<div>
				<h2 id="business-new" class="font-display text-2xl uppercase">{m.admin_new()}</h2>
				<p class="mt-1 text-muted">{m.admin_new_lead()}</p>
			</div>
			{#if created}
				<p role="status" class="font-semibold">
					{m.admin_created({ name: created.name, email: created.email })}
				</p>
			{/if}
			{#if failure === 'unavailable'}
				<p role="alert" class="font-medium text-danger">{m.auth_error_unavailable()}</p>
			{/if}
			<form method="POST" action="?/create" class="flex flex-col gap-6" use:enhance={create}>
				<Field
					label={m.admin_name()}
					hint={m.admin_name_hint()}
					error={wrong('name') ? m.admin_error_name() : undefined}
					required
				>
					{#snippet children(control)}
						<TextInput
							{control}
							name="name"
							maxlength={120}
							autocomplete="off"
							value={typed?.name ?? ''}
						/>
					{/snippet}
				</Field>
				<Field
					label={m.admin_member_email()}
					error={failure === 'taken'
						? m.admin_error_taken()
						: wrong('email')
							? m.auth_error_email()
							: undefined}
					required
				>
					{#snippet children(control)}
						<TextInput
							{control}
							name="email"
							type="email"
							autocomplete="off"
							spellcheck={false}
							value={typed?.email ?? ''}
						/>
					{/snippet}
				</Field>
				<Field
					label={m.admin_member_password()}
					hint={m.auth_password_hint()}
					error={wrong('password') ? m.auth_error_password() : undefined}
					required
				>
					{#snippet children(control)}
						<PasswordInput
							{control}
							name="password"
							autocomplete="new-password"
							showLabel={m.auth_show_password()}
							hideLabel={m.auth_hide_password()}
						/>
					{/snippet}
				</Field>
				<div><Button type="submit" loading={busy}>{m.admin_create()}</Button></div>
			</form>
		</section>
	</div>
</div>
