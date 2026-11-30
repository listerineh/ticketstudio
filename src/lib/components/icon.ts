import type { Component } from 'svelte';

/** A Lucide icon (or any icon component drawn the same way): decorative, sized in px. */
export type IconComponent = Component<{
	size?: number;
	'aria-hidden'?: boolean | 'true';
	class?: string;
}>;
