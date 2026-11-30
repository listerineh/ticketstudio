import type { StorybookConfig } from '@storybook/sveltekit';
import type { PluginOption } from 'vite';

// @storybook/sveltekit 10.6 removes SvelteKit 2's app plugins by name (compile, guard). SvelteKit 3
// added more, and its dev-server setup evaluates the app's routes inside Storybook. Components need
// none of them; they keep Svelte compilation, root resolution and $env.
const APP_ONLY_PLUGINS = [
	'vite-plugin-sveltekit-setup',
	'vite-plugin-sveltekit-setup:optimize-remote-functions',
	'sveltekit-manifest',
	'vite-plugin-sveltekit-remote',
	'vite-plugin-sveltekit-remote-guard',
	'vite-plugin-sveltekit-adapter',
	'vite-plugin-sveltekit-service-worker'
];

async function flatten(plugins: PluginOption[]): Promise<PluginOption[]> {
	const out: PluginOption[] = [];
	for (const entry of plugins) {
		const plugin = await entry;
		if (Array.isArray(plugin)) out.push(...(await flatten(plugin)));
		else if (plugin) out.push(plugin);
	}
	return out;
}

const config: StorybookConfig = {
	stories: ['../src/**/*.stories.@(ts|svelte)'],
	addons: ['@storybook/addon-svelte-csf', '@storybook/addon-a11y', '@storybook/addon-docs'],
	framework: { name: '@storybook/sveltekit', options: {} },
	async viteFinal(viteConfig) {
		const plugins = await flatten(viteConfig.plugins ?? []);
		return {
			...viteConfig,
			plugins: plugins.filter(
				(p) => !(p && typeof p === 'object' && 'name' in p && APP_ONLY_PLUGINS.includes(p.name))
			)
		};
	}
};

export default config;
