import { describe, expect, it } from 'vitest';
import { DEFAULT_STAMPS } from '#lib/shared/domain/constants.ts';
import type { BoardItem } from '#lib/shared/domain/types.ts';
import { parseStamps, parseViewport, recentStamps, toNodes } from './nodes.ts';

const stamp = (id: string, text: string, color: BoardItem['color']): BoardItem => ({
	id,
	kind: 'stamp',
	x: 0,
	y: 0,
	text,
	color,
	width: null,
	height: null,
	task: null
});

describe('toNodes', () => {
	it('maps each item to a node of its kind at its position', () => {
		const nodes = toNodes(
			[
				{
					id: 'a',
					kind: 'text',
					x: 3,
					y: 4,
					text: 'hi',
					color: null,
					width: null,
					height: null,
					task: null
				}
			],
			{ editable: false }
		);
		expect(nodes).toMatchObject([{ id: 'a', type: 'text', position: { x: 3, y: 4 } }]);
		expect(nodes[0].data.editable).toBe(false);
	});

	it('gives cards a default width and the saved size', () => {
		const note = { ...stamp('a', 'hi', null), kind: 'text' as const };
		const [plain, sized] = toNodes([note, { ...note, id: 'b', width: 300, height: 90 }], {
			editable: true
		});
		expect(plain).toMatchObject({ width: 224 });
		expect(plain).not.toHaveProperty('height');
		expect(sized).toMatchObject({ width: 300, height: 90 });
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

	it('appends saved stamps last and drops duplicates of defaults and board stamps', () => {
		const saved = [
			{ label: 'Mine', color: 'red' as const },
			DEFAULT_STAMPS[0],
			{ label: 'A', color: 'red' as const }
		];
		expect(recentStamps([stamp('1', 'A', 'red')], saved)).toEqual([
			...DEFAULT_STAMPS,
			{ label: 'A', color: 'red' },
			{ label: 'Mine', color: 'red' }
		]);
	});
});

describe('parseStamps', () => {
	it('falls back to an empty list on missing or bad JSON', () => {
		expect(parseStamps(null)).toEqual([]);
		expect(parseStamps('{oops')).toEqual([]);
		expect(parseStamps('{"a":1}')).toEqual([]);
	});

	it('keeps only valid stamps', () => {
		const raw = JSON.stringify([
			{ label: 'Ok', color: 'blue' },
			{ label: '', color: 'blue' },
			{ label: 'X', color: 'nope' },
			3
		]);
		expect(parseStamps(raw)).toEqual([{ label: 'Ok', color: 'blue' }]);
	});
});

describe('parseViewport', () => {
	it('reads a stored viewport and refuses anything else', () => {
		expect(parseViewport('{"x":-40,"y":12.5,"zoom":1.2}')).toEqual({ x: -40, y: 12.5, zoom: 1.2 });
		expect(parseViewport(null)).toBeUndefined();
		expect(parseViewport('not json')).toBeUndefined();
		expect(parseViewport('{"x":1,"y":2}')).toBeUndefined();
		expect(parseViewport('{"x":1,"y":2,"zoom":0}')).toBeUndefined();
		expect(parseViewport('[]')).toBeUndefined();
	});
});
