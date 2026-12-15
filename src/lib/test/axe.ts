import axe from 'axe-core';
import { expect } from 'vitest';

/** Runs axe on a rendered element and fails with the rule ids that were violated. */
export async function expectNoAxeViolations(element: Element): Promise<void> {
	// A click leaves the pointer on its button, whose hover colours then fade in over
	// --duration-fast. Measured mid-fade, its text and background are neither state's colours
	// and colour contrast can fail (seen twice in CI on MapPin), so axe waits for the end state.
	// A spinner runs forever; only what will end is waited for.
	const ending = element
		.getAnimations({ subtree: true })
		.filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
	// A transition cut short rejects `finished`; what replaces it is the state to measure.
	await Promise.all(ending.map((a) => a.finished.catch(() => undefined)));
	const results = await axe.run(element, {
		// Colour contrast needs real fonts and layout; tokens.css is held to AA by contrast.spec.ts.
		rules: { region: { enabled: false } }
	});
	const found = results.violations.map(
		(v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`
	);
	expect(found).toEqual([]);
}
