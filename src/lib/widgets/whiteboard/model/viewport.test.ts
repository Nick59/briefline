import { describe, expect, it } from 'vitest';
import { fitInto } from './viewport.ts';

describe('fitInto', () => {
	it('keeps the centre and scales by the tighter side', () => {
		const view = { x: -100, y: 50, zoom: 2 };
		const fitted = fitInto(view, { width: 1600, height: 800 }, { width: 800, height: 200 });
		expect(fitted.zoom).toBe(0.5);
		// The flow point at the centre of the big view lands at the centre of the small one.
		const centre = { x: (800 - view.x) / view.zoom, y: (400 - view.y) / view.zoom };
		expect(centre.x * fitted.zoom + fitted.x).toBe(400);
		expect(centre.y * fitted.zoom + fitted.y).toBe(100);
	});

	it('leaves a view alone when the sizes match', () => {
		const view = { x: 12, y: -30, zoom: 1.5 };
		const size = { width: 1000, height: 600 };
		expect(fitInto(view, size, size)).toEqual(view);
	});
});
