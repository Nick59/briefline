import { describe, expect, it } from 'vitest';
import { nextSlot } from './board-layout.ts';

const item = (id: string, kind: 'task' | 'text' | 'stamp', x: number, y: number) => ({
	id,
	kind,
	x,
	y
});

describe('nextSlot', () => {
	it('starts the column of each kind on an empty board', () => {
		expect(nextSlot([], 'task')).toEqual({ x: 0, y: 0 });
		expect(nextSlot([], 'text')).toEqual({ x: 256, y: 0 });
	});

	it('goes under the last note and ignores tasks and stamps', () => {
		const items = [
			item('a', 'text', 256, 0),
			item('b', 'text', 300, 136),
			item('c', 'task', 0, 500),
			item('d', 'stamp', 10, 900)
		];
		expect(nextSlot(items, 'text')).toEqual({ x: 300, y: 136 + 120 + 16 });
		expect(nextSlot(items, 'task')).toEqual({ x: 0, y: 500 + 96 + 16 });
	});

	it('uses the provided height, else the default', () => {
		const items = [item('a', 'text', 0, 0)];
		expect(nextSlot(items, 'text', () => 200)).toEqual({ x: 0, y: 216 });
		expect(nextSlot(items, 'text', () => undefined)).toEqual({ x: 0, y: 136 });
	});

	it('uses the height of the item when none is measured', () => {
		const items = [{ ...item('a', 'text', 0, 0), height: 300 }];
		expect(nextSlot(items, 'text')).toEqual({ x: 0, y: 316 });
		expect(nextSlot(items, 'text', () => 200)).toEqual({ x: 0, y: 216 });
	});

	it('returns integers', () => {
		expect(nextSlot([item('a', 'task', 1.4, 2.6)], 'task')).toEqual({ x: 1, y: 115 });
	});
});
