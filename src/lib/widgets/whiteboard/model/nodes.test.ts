import { describe, expect, it } from 'vitest';
import { toNodes } from './nodes.ts';

describe('toNodes', () => {
	it('maps each item to a node of its kind at its position', () => {
		const nodes = toNodes([{ id: 'a', kind: 'text', x: 3, y: 4, text: 'hi', task: null }], {
			editable: false
		});
		expect(nodes).toMatchObject([{ id: 'a', type: 'text', position: { x: 3, y: 4 } }]);
		expect(nodes[0].data.editable).toBe(false);
	});
});
