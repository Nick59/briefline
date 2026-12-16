import type { Viewport } from '@xyflow/svelte';

export interface Size {
	width: number;
	height: number;
}

/** Shows in `to` what `view` showed in `from`: same centre, zoomed out until it all fits. */
export function fitInto(view: Viewport, from: Size, to: Size): Viewport {
	const zoom = view.zoom * Math.min(to.width / from.width, to.height / from.height);
	const centreX = (from.width / 2 - view.x) / view.zoom;
	const centreY = (from.height / 2 - view.y) / view.zoom;
	return { x: to.width / 2 - centreX * zoom, y: to.height / 2 - centreY * zoom, zoom };
}
