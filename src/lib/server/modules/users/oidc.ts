import * as client from 'openid-client';

export interface OidcSettings {
	issuer: string;
	clientId: string;
	clientSecret: string;
	name: string | null;
}

/** What the callback must remember from the moment the user left for the provider. */
export interface OidcTransaction {
	state: string;
	nonce: string;
	verifier: string;
}

export interface OidcClaims {
	issuer: string;
	subject: string;
	email: string | null;
	emailVerified: boolean;
	name: string | null;
	preferredUsername: string | null;
}

export class OidcUnavailableError extends Error {}

export interface OidcClient {
	authorizationUrl(redirectUri: string): Promise<{ url: string; transaction: OidcTransaction }>;
	/** Validates state, nonce, PKCE and the ID token; throws on any mismatch. */
	exchange(callbackUrl: URL, transaction: OidcTransaction): Promise<OidcClaims>;
}

const str = (value: unknown) => (typeof value === 'string' && value ? value : null);

export class OpenIdClient implements OidcClient {
	// Cached on success only, so a provider that was down at the first click is retried.
	#configuration: Promise<client.Configuration> | undefined;

	constructor(private readonly settings: OidcSettings) {}

	#discover() {
		const issuer = new URL(this.settings.issuer);
		const attempt = client.discovery(
			issuer,
			this.settings.clientId,
			this.settings.clientSecret,
			undefined,
			issuer.protocol === 'http:' ? { execute: [client.allowInsecureRequests] } : undefined
		);
		this.#configuration = attempt;
		attempt.catch(() => {
			if (this.#configuration === attempt) this.#configuration = undefined;
		});
		return attempt;
	}

	async #config() {
		try {
			return await (this.#configuration ?? this.#discover());
		} catch (cause) {
			throw new OidcUnavailableError('The identity provider could not be reached', { cause });
		}
	}

	async authorizationUrl(redirectUri: string) {
		const config = await this.#config();
		const transaction = {
			state: client.randomState(),
			nonce: client.randomNonce(),
			verifier: client.randomPKCECodeVerifier()
		};
		const url = client.buildAuthorizationUrl(config, {
			redirect_uri: redirectUri,
			scope: 'openid email profile',
			state: transaction.state,
			nonce: transaction.nonce,
			code_challenge: await client.calculatePKCECodeChallenge(transaction.verifier),
			code_challenge_method: 'S256'
		});
		return { url: url.href, transaction };
	}

	async exchange(callbackUrl: URL, { state, nonce, verifier }: OidcTransaction) {
		const config = await this.#config();
		const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
			expectedState: state,
			expectedNonce: nonce,
			pkceCodeVerifier: verifier,
			idTokenExpected: true
		});
		const claims = tokens.claims()!;
		return {
			issuer: config.serverMetadata().issuer,
			subject: claims.sub,
			email: str(claims.email),
			// Some providers send the flag as the string "true"; only a real boolean counts.
			emailVerified: claims.email_verified === true,
			name: str(claims.name),
			preferredUsername: str(claims.preferred_username)
		} satisfies OidcClaims;
	}
}

export const createOidcClient = (settings: OidcSettings | null): OidcClient | null =>
	settings ? new OpenIdClient(settings) : null;
