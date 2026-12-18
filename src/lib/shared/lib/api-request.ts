import { apiRoutes, type OperationName } from '../domain/api-routes.ts';

/** Use the same path parameters and HTTP methods as the server router. */
export async function requestOperation<T>(
	name: OperationName,
	input: Record<string, unknown>,
	signal?: AbortSignal
): Promise<T> {
	const route = apiRoutes[name];
	const fields = { ...input };
	const path = route.path.replace(/\{(\w+)\}/g, (_, key: string) => {
		const value = fields[key];
		if (
			typeof value !== 'string' ||
			!value ||
			value === '.' ||
			value === '..' ||
			/[/\\%]/.test(value)
		) {
			throw new Error(`Invalid path parameter: ${key}`);
		}
		delete fields[key];
		return encodeURIComponent(value);
	});

	const options: RequestInit = { method: route.method, signal };
	let url = `/api/v1${path}`;
	if (route.method === 'GET' || route.method === 'DELETE') {
		const query = new URLSearchParams();
		for (const [key, value] of Object.entries(fields)) {
			if (value !== undefined) query.set(key, String(value));
		}
		if (query.size) url += `?${query}`;
	} else {
		options.headers = { 'content-type': 'application/json' };
		options.body = JSON.stringify(fields);
	}

	const response = await fetch(url, options);
	if (!response.ok) {
		const failure = await response.json().catch(() => null);
		throw new Error(failure?.error?.message ?? `Request failed (${response.status})`);
	}
	return response.json();
}
