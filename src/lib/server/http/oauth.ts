import { OAuthError } from '../modules/oauth/service.ts';
import { clientIp } from './form-action.ts';

const NO_STORE = { 'cache-control': 'no-store', pragma: 'no-cache' };

export const jsonNoStore = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: NO_STORE });

/** RFC 6749 section 5.2 error body; any other failure is not ours to describe. */
export function oauthFailure(error: unknown) {
	if (!(error instanceof OAuthError)) throw error;
	return jsonNoStore({ error: error.code, error_description: error.message }, error.status);
}

export const formParams = async (request: Request): Promise<(name: string) => unknown> => {
	const form = await request.formData().catch(() => new FormData());
	return (name) => form.get(name);
};

export { clientIp };
