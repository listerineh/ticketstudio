import type { Preview } from '@storybook/sveltekit';
import '../src/routes/layout.css';

const preview: Preview = {
	parameters: {
		// Accessibility violations fail the story (addon-a11y runs axe on every story).
		a11y: { test: 'error' },
		backgrounds: { disable: true },
		layout: 'padded'
	},
	globalTypes: {
		theme: {
			description: 'Theme',
			toolbar: {
				icon: 'contrast',
				items: [
					{ value: 'dark', title: 'Dark (poster black)' },
					{ value: 'light', title: 'Light (poster paper)' }
				],
				dynamicTitle: true
			}
		}
	},
	initialGlobals: { theme: 'dark' },
	decorators: [
		(story, context) => {
			// The same switch the app uses: data-theme pins color-scheme, tokens follow.
			document.documentElement.dataset.theme = context.globals.theme;
			return story();
		}
	]
};

export default preview;
