import { randomBytes } from 'node:crypto';
import {
	emailSchema,
	passwordSchema,
	signupSchema,
	userNameSchema,
	type SignupInput
} from '#lib/shared/domain/schemas.ts';
import { hashPassword, verifyPassword, type ScryptParams } from '../../auth/password.ts';
import { hashToken, newToken, type SessionStore } from '../../auth/sessions.ts';
import { LoginThrottle } from '../../auth/throttle.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import {
	AccountExistsError,
	InvalidCredentialsError,
	InvalidInputError,
	TooManyAttemptsError
} from '../../core/errors.ts';
import { newId } from '../../core/ids.ts';
import { safeNext } from '../../http/safe-next.ts';
import { asSystem, currentViewer, type Viewer } from '../../core/viewer.ts';
import { advisoryLock, transaction } from '../../db/connection.ts';
import type { Mailer } from './mailer.ts';
import type { OidcClaims } from './oidc.ts';
import type { TokenKind, UserRecord } from './repository.ts';

const HOUR_MS = 60 * 60 * 1000;
export const SIGNUP_TTL_MS = HOUR_MS;
export const RESET_TTL_MS = HOUR_MS;

export interface RequestInfo {
	ip?: string;
	/** Origin that links in emails point to. */
	baseUrl: string;
	/** Same-site page the person was heading to; the signup link carries it through. */
	next?: string;
}

export interface UserServiceOptions {
	sessions: SessionStore;
	/** Ends every OAuth grant of a user. */
	revokeGrants: (userId: string) => Promise<void>;
	mailer: Mailer;
	clock?: () => number;
	passwordParams?: ScryptParams;
	/** Mail-triggering requests per address and quarter hour; only the browser tests raise it. */
	requestLimit?: number;
}

export interface LoggedIn {
	token: string;
	expiresAt: Date;
	userId: string;
}

export class UserService {
	readonly #clock: () => number;
	readonly #logins: LoginThrottle;
	readonly #requests: LoginThrottle;
	readonly #background = new Set<Promise<void>>();
	readonly #loginsByIp: LoginThrottle;
	readonly #signupMails: LoginThrottle;
	#dummyHash: Promise<string> | undefined;
	/** Runs inside the transaction that creates the very first account. */
	afterFirstUser: ((teamId: string) => Promise<void>) | undefined;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly options: UserServiceOptions
	) {
		this.#clock = options.clock ?? Date.now;
		this.#logins = new LoginThrottle(this.#clock);
		this.#loginsByIp = new LoginThrottle(this.#clock, 30);
		this.#requests = new LoginThrottle(this.#clock, options.requestLimit ?? 10);
		this.#signupMails = new LoginThrottle(this.#clock, 3, HOUR_MS);
	}

	#iso = () => new Date(this.#clock()).toISOString();

	/** A user and their personal team, created together. */
	async createUser(input: {
		email: string | null;
		name: string;
		passwordHash: string | null;
	}): Promise<{ user: UserRecord; teamId: string }> {
		const at = this.#iso();
		const { users, teams } = this.deps.repos;
		return await transaction(this.deps.db, async () => {
			const user: UserRecord = {
				id: newId(),
				email: input.email,
				name: userNameSchema.parse(input.name),
				passwordHash: input.passwordHash,
				createdAt: at
			};
			await users.insert(user);
			const teamId = newId();
			await teams.insert({
				id: teamId,
				name: `${user.name}'s projects`,
				isPersonal: true,
				createdAt: at
			});
			await teams.addMember(teamId, user.id, 'owner', at);
			return { user, teamId };
		});
	}

	/**
	 * Tells whether the address has an account. For an unknown one it mails a signup link, unless
	 * the address already got its quota, and the caller answers "sent" either way.
	 */
	async identify(rawEmail: string, request: RequestInfo): Promise<{ known: boolean }> {
		const email = emailSchema.parse(rawEmail);
		this.#throttleRequest('identify', request);
		const { users } = this.deps.repos;
		if (await users.findByEmail(email)) return { known: true };
		const key = email.toLowerCase();
		if (this.#signupMails.blocked(key)) return { known: false };
		this.#signupMails.record(key);
		const next = safeNext(request.next);
		await users.expireSignupTokens(email, this.#iso());
		const token = newToken();
		await users.insertSignupToken(
			hashToken(token),
			email,
			next,
			new Date(this.#clock() + SIGNUP_TTL_MS).toISOString(),
			this.#iso()
		);
		this.#send({
			to: email,
			subject: 'Finish creating your Briefline account',
			text: `Hi,\n\nChoose a name and a password to finish creating your Briefline account:\n${request.baseUrl}/signup/${token}\n\nThe link works once and expires in 1 hour. If you did not ask for it, ignore this message.\n`
		});
		return { known: false };
	}

	/** Reads a signup link without using it up: mail scanners open links. */
	async peekSignup(token: string): Promise<{ email: string; next: string } | null> {
		const link = await this.deps.repos.users.peekSignupToken(hashToken(token), this.#iso());
		return link && { email: link.email, next: safeNext(link.next) };
	}

	/** Creates the account a signup link was mailed for. The first account ever also gets the demo data. */
	async completeSignup(
		token: string,
		input: SignupInput,
		request: Pick<RequestInfo, 'ip'>
	): Promise<LoggedIn & { next: string }> {
		// Validated before the link is consumed, so a short password does not burn it.
		const data = signupSchema.parse(input);
		this.#throttleRequest('signup', request);
		const passwordHash = await hashPassword(data.password, this.options.passwordParams);
		const { users } = this.deps.repos;
		// System scope for the whole transaction: the demo seed and the after-commit listeners it triggers act for nobody.
		const done = await asSystem(() =>
			transaction(this.deps.db, async () => {
				await advisoryLock(this.deps.db, 'users');
				const link = await users.consumeSignupToken(hashToken(token), this.#iso());
				if (!link) throw new InvalidInputError('This link is invalid or has expired');
				if (await users.findByEmail(link.email)) throw new AccountExistsError();
				const first = (await users.count()) === 0;
				const created = await this.createUser({
					email: link.email,
					name: data.name,
					passwordHash
				});
				if (first) await this.afterFirstUser?.(created.teamId);
				return { userId: created.user.id, next: safeNext(link.next) };
			})
		);
		return {
			...(await this.options.sessions.create(done.userId)),
			userId: done.userId,
			next: done.next
		};
	}

	async login(input: { email: string; password: string }, request: Pick<RequestInfo, 'ip'>) {
		const email = emailSchema.safeParse(input.email);
		const key = `${request.ip ?? 'unknown'}|${(email.data ?? input.email).toLowerCase()}`;
		const ip = request.ip ?? 'unknown';
		if (this.#logins.blocked(key) || this.#loginsByIp.blocked(ip)) throw new TooManyAttemptsError();
		const user = email.success ? await this.deps.repos.users.findByEmail(email.data) : undefined;
		// Hash against a dummy for an unknown account so the response time does not tell it apart.
		const matches = await verifyPassword(
			input.password,
			user?.passwordHash ?? (await this.#dummy())
		);
		if (!user?.passwordHash || !matches) {
			this.#logins.record(key);
			this.#loginsByIp.record(ip);
			throw new InvalidCredentialsError();
		}
		this.#logins.reset(key);
		return { ...(await this.options.sessions.create(user.id)), userId: user.id } satisfies LoggedIn;
	}

	/** Signs in through an identity provider that has already vouched for the claims. */
	async loginWithOidc(claims: OidcClaims): Promise<LoggedIn> {
		const { users } = this.deps.repos;
		const userId = await asSystem(() =>
			transaction(this.deps.db, async () => {
				await advisoryLock(this.deps.db, 'users');
				const known = await users.findByIdentity(claims.issuer, claims.subject);
				if (known) return known.id;
				const email = claims.emailVerified ? claims.email : null;
				const match = email ? await users.findByEmail(email) : undefined;
				if (match) {
					await users.insertIdentity(claims.issuer, claims.subject, match.id, this.#iso());
					return match.id;
				}
				const first = (await users.count()) === 0;
				const created = await this.createUser({
					email,
					name: oidcName(claims),
					passwordHash: null
				});
				await users.insertIdentity(claims.issuer, claims.subject, created.user.id, this.#iso());
				if (first) await this.afterFirstUser?.(created.teamId);
				return created.user.id;
			})
		);
		return { ...(await this.options.sessions.create(userId)), userId };
	}

	async logout(token: string | undefined): Promise<void> {
		if (token) await this.options.sessions.destroy(token);
	}

	/** The viewer for a login token, or null when it is unknown or expired. */
	async viewerFor(token: string | undefined): Promise<Viewer | null> {
		const userId = await this.options.sessions.resolve(token);
		return userId ? await this.viewerOf(userId) : null;
	}

	async viewerOf(userId: string): Promise<Viewer | null> {
		const { users, teams } = this.deps.repos;
		const user = await users.find(userId);
		if (!user) return null;
		return { userId, name: user.name, teamIds: (await teams.teamsOf(userId)).map((t) => t.id) };
	}

	/** Renames the signed-in user; their name on old content follows because authors are joined by id. */
	async rename(name: string): Promise<void> {
		const clean = userNameSchema.parse(name);
		await this.deps.repos.users.setName(currentViewer().userId, clean);
	}

	/** The viewer's own teams, personal one first. */
	async teams() {
		return await this.deps.repos.teams.teamsOf(currentViewer().userId);
	}

	/** Mails a reset link to an account. Answers the same whether or not the address is known. */
	async forgotPassword(rawEmail: string, request: RequestInfo): Promise<void> {
		this.#throttleRequest('forgot', request);
		const email = emailSchema.safeParse(rawEmail);
		if (!email.success) return;
		const { users } = this.deps.repos;
		const user = await users.findByEmail(email.data);
		if (!user?.email) return;
		await users.expireTokens(user.id, 'reset', this.#iso());
		const token = await this.#issueToken(user.id, 'reset', RESET_TTL_MS);
		this.#send({
			to: user.email,
			subject: 'Reset your Briefline password',
			text: `Hi ${user.name},\n\nSomeone asked to reset the password of your Briefline account. Choose a new one here:\n${request.baseUrl}/reset-password/${token}\n\nThe link works once and expires in 1 hour. If this was not you, ignore this message.\n`
		});
	}

	/** Sets a new password and signs the account out everywhere. */
	async resetPassword(token: string, password: string): Promise<void> {
		const parsed = passwordSchema.safeParse(password);
		if (!parsed.success) throw new InvalidInputError(parsed.error.issues[0].message);
		const passwordHash = await hashPassword(parsed.data, this.options.passwordParams);
		const { users } = this.deps.repos;
		await transaction(this.deps.db, async () => {
			const userId = await users.consumeToken(hashToken(token), 'reset', this.#iso());
			if (!userId) throw new InvalidInputError('This link is invalid or has expired');
			await users.setPassword(userId, passwordHash);
			await this.options.sessions.destroyAll(userId);
			await this.options.revokeGrants(userId);
		});
	}

	/** Removes expired sessions and tokens, and the throttle keys nobody asked about again. */
	async sweep(): Promise<void> {
		for (const throttle of [this.#logins, this.#loginsByIp, this.#requests, this.#signupMails])
			throttle.purge();
		await this.options.sessions.purge();
		await this.deps.repos.users.purgeTokens(this.#iso());
	}

	/** Resolves when every mail started so far has been handed to the mailer. */
	async idle(): Promise<void> {
		await Promise.allSettled([...this.#background]);
	}

	#throttleRequest(action: string, { ip }: Pick<RequestInfo, 'ip'>) {
		const key = `${action}|${ip ?? 'unknown'}`;
		if (this.#requests.blocked(key)) throw new TooManyAttemptsError();
		this.#requests.record(key);
	}

	async #issueToken(userId: string, kind: TokenKind, ttlMs: number): Promise<string> {
		const token = newToken();
		await this.deps.repos.users.insertToken(
			hashToken(token),
			userId,
			kind,
			new Date(this.#clock() + ttlMs).toISOString(),
			this.#iso()
		);
		return token;
	}

	/** Not awaited by callers: a reply that waits for the mail server would tell known addresses from unknown ones. */
	#send(mail: Parameters<Mailer['send']>[0]) {
		const sending = this.options.mailer
			.send(mail)
			.catch((error) => console.error('[mail] sending failed', error))
			.finally(() => this.#background.delete(sending));
		this.#background.add(sending);
	}

	#dummy(): Promise<string> {
		return (this.#dummyHash ??= hashPassword(
			randomBytes(16).toString('hex'),
			this.options.passwordParams
		));
	}
}

/** The first usable of name, preferred username and the address's local part, made fit for the name rules. */
function oidcName(claims: OidcClaims): string {
	const candidates = [claims.name, claims.preferredUsername, claims.email?.split('@')[0]];
	for (const candidate of candidates) {
		const cleaned = candidate?.replaceAll(':', '').trim().slice(0, 60).trim();
		if (cleaned && userNameSchema.safeParse(cleaned).success) return cleaned;
	}
	return 'user';
}
