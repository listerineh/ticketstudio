import axe from 'axe-core';
import { expect } from 'vitest';

/** Runs axe on a rendered element and fails with the rule ids that were violated. */
export async function expectNoAxeViolations(element: Element): Promise<void> {
	// A click leaves the pointer on its button, whose hover colours then fade in over
	// --duration-fast. Measured mid-fade, text and background are neither state's colours and
	// colour contrast can fail (three times in CI on MapPin). Waiting for running transitions was
	// not enough: "Show the map" swaps in a new button under the pointer, whose hover can begin
	// after any snapshot of the running ones. With transitions off, every style is its end state.
	const still = document.createElement('style');
	still.textContent = '*, *::before, *::after { transition: none !important; }';
	document.head.append(still);
	let results: axe.AxeResults;
	try {
		// Two frames: the hover state and the restyle without transitions are both applied.
		await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
		results = await axe.run(element, {
			// Colour contrast needs real fonts and layout; tokens.css is held to AA by contrast.spec.ts.
			rules: { region: { enabled: false } }
		});
	} finally {
		still.remove();
	}
	const found = results.violations.map(
		(v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`
	);
	expect(found).toEqual([]);
}
