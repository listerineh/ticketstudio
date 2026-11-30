<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import FieldFixture from './fixtures/FieldFixture.svelte';

	const zones = [
		{ value: 'platea', label: 'Platea · $65' },
		{ value: 'balcon', label: 'Balcón · $45' },
		{ value: 'general', label: 'General · $35' },
		{ value: 'palco', label: 'Palco · sold out', disabled: true }
	];

	const { Story } = defineMeta({
		title: 'Design system/Fields',
		component: FieldFixture,
		args: { kind: 'text', label: 'Email', required: false, disabled: false },
		argTypes: { kind: { control: 'inline-radio', options: ['text', 'password', 'select'] } }
	});
</script>

<Story name="Text" args={{ hint: 'We send your tickets here.' }} />
<Story
	name="Text with an error"
	args={{ value: 'ana@', error: 'Enter a full email, like ana@example.com.' }}
/>
<Story name="Required" args={{ required: true }} />
<Story name="Disabled" args={{ disabled: true, value: 'ana@example.com' }} />
<Story name="Password" args={{ kind: 'password', label: 'Password', value: 'secret-pass' }} />
<Story name="Select" args={{ kind: 'select', label: 'Zone', options: zones }} />
<Story
	name="Select with an error"
	args={{ kind: 'select', label: 'Zone', options: zones, error: 'Choose a zone to see its seats.' }}
/>
