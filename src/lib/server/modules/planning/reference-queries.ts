import { ConflictError } from '../../core/errors.ts';

export function referenceParams(value: string, keysOnly: boolean) {
	const slash = value.indexOf('/');
	return {
		id: slash < 0 && !keysOnly ? value : null,
		key: (slash < 0 ? value : value.slice(slash + 1)).toUpperCase(),
		slug: slash < 0 ? null : value.slice(0, slash).toLowerCase()
	};
}

export function uniqueReference<T>(rows: T[], value: string): T | undefined {
	if (rows.length > 1)
		throw new ConflictError(
			`'${value}' is ambiguous. Use a team slug followed by / and the key, or use the ID.`
		);
	return rows[0];
}
