<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Checkbox from './Checkbox.svelte';

	const { Story } = defineMeta({
		title: 'Design system/Checkbox',
		component: Checkbox,
		args: { label: 'I understand that the layout and prices lock', name: 'confirm' }
	});
</script>

<Story name="Unchecked" />

<Story name="Checked" args={{ checked: true }} />

<Story name="With a hint" args={{ hint: 'Name, date and description stay editable.' }} />

<Story name="With an error" args={{ error: 'Tick the box to publish.' }} />

<Story name="Disabled" args={{ disabled: true }} />
