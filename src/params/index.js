/**
 * Route parameter matchers (SvelteKit 3: one module with a `params` object). The build loads it
 * with Node's plain `import()`, so it is JavaScript (typed with JSDoc) and imports nothing; the
 * wizard's steps live here and `#lib/studio/wizard` takes them from here.
 */

/** The event wizard's steps, in order (T5). */
export const WIZARD_STEPS = /** @type {const} */ ([
	'details',
	'layout',
	'prices',
	'limit',
	'review'
]);

/** @typedef {(typeof WIZARD_STEPS)[number]} WizardStep */

/**
 * @param {string} value
 * @returns {value is WizardStep}
 */
export const isWizardStep = (value) =>
	/** @type {readonly string[]} */ (WIZARD_STEPS).includes(value);

/**
 * A matcher is a Standard Schema (SvelteKit 3). Written by hand: zod would do, but this module
 * ships to the browser and zod would add ~25 KB to every page with a matched route.
 * @param {(value: string) => boolean} accepts
 * @param {string} what
 */
const oneOf = (accepts, what) => ({
	'~standard': {
		version: /** @type {const} */ (1),
		vendor: 'ticketstudio',
		/** @param {unknown} value */
		validate: (value) =>
			typeof value === 'string' && accepts(value)
				? { value }
				: { issues: [{ message: `not ${what}` }] }
	}
});

export const params = {
	/** `/studio/events/{id}/edit/{step}`: only the wizard's steps; anything else is the 404. */
	step: oneOf(isWizardStep, 'a wizard step')
};
