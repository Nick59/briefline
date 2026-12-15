import { describe, expect, it } from 'vitest';
import { DEFAULT_STAMPS } from '#lib/shared/domain/constants.ts';
import type { BoardItem } from '#lib/shared/domain/types.ts';
import { recentStamps, toNodes } from './nodes.ts';

const stamp = (id: string, text: string, color: BoardItem['color']): BoardItem => ({
	id,
	kind: 'stamp',
	x: 0,
	y: 0,
	text,
	color,
	task: null
});

describe('toNodes', () => {
	it('maps each item to a node of its kind at its position', () => {
		const nodes = toNodes(
			[{ id: 'a', kind: 'text', x: 3, y: 4, text: 'hi', color: null, task: null }],
			{ editable: false }
		);
		expect(nodes).toMatchObject([{ id: 'a', type: 'text', position: { x: 3, y: 4 } }]);
		expect(nodes[0].data.editable).toBe(false);
	});

	it('maps a stamp item to a stamp node', () => {
		const nodes = toNodes([stamp('b', 'Tests', 'blue')], { editable: true });
		expect(nodes[0].type).toBe('stamp');
	});
});

describe('recentStamps', () => {
	it('falls back to the defaults when the board has no stamp', () => {
		expect(recentStamps([])).toEqual(DEFAULT_STAMPS);
	});

	it('keeps the defaults first, then each new pair once in first-use order', () => {
		const items = [
			stamp('1', 'A', 'red'),
			stamp('2', 'B', 'blue'),
			stamp('3', 'A', 'red'),
			stamp('4', DEFAULT_STAMPS[0].label, DEFAULT_STAMPS[0].color)
		];
		expect(recentStamps(items)).toEqual([
			...DEFAULT_STAMPS,
			{ label: 'A', color: 'red' },
			{ label: 'B', color: 'blue' }
		]);
	});
});
