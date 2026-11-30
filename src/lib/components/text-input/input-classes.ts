/** The look every text-like control shares: a square, 2px-ruled field, 48px tall for thumbs. */
export const inputClasses = (invalid: boolean) =>
	[
		'h-12 w-full rounded-none bg-ground-raised px-3 text-base text-text',
		'border-[length:var(--border-width)] placeholder:text-muted',
		'transition-[border-color] duration-[var(--duration-fast)] ease-[var(--ease-out)]',
		'disabled:cursor-not-allowed disabled:opacity-50',
		invalid ? 'border-danger' : 'border-line hover:border-line-strong'
	].join(' ');
