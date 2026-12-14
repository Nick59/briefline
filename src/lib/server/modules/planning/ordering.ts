interface Positioned {
	id: string;
	position: number;
}

/** The siblings without `item`, with `item` inserted before `before`, or last when `before` is null. */
export function placeBefore<T extends Positioned>(siblings: T[], item: T, before: T | null): T[] {
	const order = siblings.filter((s) => s.id !== item.id);
	const index = before ? order.findIndex((s) => s.id === before.id) : order.length;
	order.splice(index, 0, item);
	return order;
}

/** Numbers `order` from 0, writing only the rows whose position changed, and `alwaysWrite` regardless. */
export async function renumber(
	order: Positioned[],
	setPosition: (id: string, position: number) => Promise<void>,
	alwaysWrite?: string
): Promise<void> {
	for (const [position, s] of order.entries()) {
		if (s.position !== position || s.id === alwaysWrite) await setPosition(s.id, position);
	}
}
