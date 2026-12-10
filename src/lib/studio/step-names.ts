import { m } from '#lib/paraglide/messages.js';
import type { WizardStep } from './wizard.js';

/** A step's name in the visitor's language. */
export const stepName = (step: WizardStep): string =>
	({
		details: m.wizard_step_details,
		layout: m.wizard_step_layout,
		prices: m.wizard_step_prices,
		limit: m.wizard_step_limit,
		review: m.wizard_step_review
	})[step]();
