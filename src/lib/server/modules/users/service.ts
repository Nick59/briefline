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
	EmailNotVerifiedError,
	InvalidCredentialsError,
	InvalidInputError,
	TooManyAttemptsError
} from '../../core/errors.ts';
import { newId } from '../../core/ids.ts';
import { asSystem, currentViewer, type Viewer } from '../../core/viewer.ts';
import { advisoryLock, transaction } from '../../db/connection.ts';
import type { Mailer } from './mailer.ts';
import type { OidcClaims } from './oidc.ts';
import type { TokenKind, UserRecord } from './repository.ts';

const HOUR_MS = 60 * 60 * 1000;
export const VERIFY_TTL_MS = 24 * HOUR_MS;
export const RESET_TTL_MS = HOUR_MS;
export const UNVERIFIED_MAX_AGE_MS = 7 * 24 * HOUR_MS;

export interface RequestInfo {
	ip?: string;
	/** Origin that links in emails point to. */
	baseUrl: string;
	/** Same-site page the person was heading to; the confirmation link carries it through to sign-in. */
	next?: string;
}

export interface UserServiceOptions {
	sessions: SessionStore;
	/** Ends every OAuth grant of a user. */
	revokeGrants: (userId: string) => Promise<void>;
	mailer: Mailer;
	clock?: () => number;
	passwordParams?: ScryptParams;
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
		this.#requests = new LoginThrottle(this.#clock, 10);
	}

	#iso = () => new Date(this.#clock()).toISOString();

	/** A user and their personal team, created together. */
	async createUser(input: {
		email: string | null;
		name: string;
		passwordHash: string | null;
		verified?: boolean;
	}): Promise<{ user: UserRecord; teamId: string }> {
		const at = this.#iso();
		const { users, teams } = this.deps.repos;
		return await transaction(this.deps.db, async () => {
			const user: UserRecord = {
				id: newId(),
				email: input.email,
				emailVerifiedAt: input.verified ? at : null,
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

	/** Creates an unverified account and mails the verification link. The first account ever also gets the demo data. */
	async signup(input: SignupInput, request: RequestInfo): Promise<void> {
		const data = signupSchema.parse(input);
		this.#throttleRequest('signup', request);
		const passwordHash = await hashPassword(data.password, this.options.passwordParams);
		const { users } = this.deps.repos;
		// System scope for the whole transaction: the demo seed and the after-commit listeners it triggers act for nobody.
		const outcome = await asSystem(() =>
			transaction(this.deps.db, async () => {
				await advisoryLock(this.deps.db, 'users');
				const existing = await users.findByEmail(data.email);
				if (existing && existing.emailVerifiedAt) return { kind: 'taken' as const, user: existing };
				// An unverified account holds no data and must not keep the address from its real owner.
				if (existing) await users.deleteWithPersonalTeam(existing.id);
				const first = (await users.count()) === 0;
				const created = await this.createUser({
					email: data.email,
					name: data.name,
					passwordHash
				});
				const issued = await this.#issueToken(created.user.id, 'verify', VERIFY_TTL_MS);
				if (first) await this.afterFirstUser?.(created.teamId);
				return { kind: 'new' as const, user: created.user, token: issued };
			})
		);
		// Both outcomes answer alike, so the form cannot be used to probe which addresses have an account.
		if (outcome.kind === 'taken') this.#mailAlreadyRegistered(outcome.user, request);
		else this.#mailVerification(outcome.user, outcome.token, request);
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
		if (!user.emailVerifiedAt) throw new EmailNotVerifiedError();
		this.#logins.reset(key);
		return { ...(await this.options.sessions.create(user.id)), userId: user.id } satisfies LoggedIn;
	}

	/**
	 * Signs in through an identity provider that has already vouched for the claims. An unverified
	 * account holding the same address may belong to an impostor, so it loses its password and sessions first.
	 */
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
					if (!match.emailVerifiedAt) {
						await users.clearPassword(match.id);
						await this.options.sessions.destroyAll(match.id);
						await users.expireAllTokens(match.id, this.#iso());
						await users.markVerified(match.id, this.#iso());
					}
					await users.insertIdentity(claims.issuer, claims.subject, match.id, this.#iso());
					return match.id;
				}
				const first = (await users.count()) === 0;
				const created = await this.createUser({
					email,
					name: oidcName(claims),
					passwordHash: null,
					verified: email !== null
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

	async hasUsers(): Promise<boolean> {
		return (await this.deps.repos.users.count()) > 0;
	}

	async verifyEmail(token: string): Promise<boolean> {
		const { users } = this.deps.repos;
		return await transaction(this.deps.db, async () => {
			// Signup deletes a stale unverified account under this lock; a verify must not land in between.
			await advisoryLock(this.deps.db, 'users');
			const userId = await users.consumeToken(hashToken(token), 'verify', this.#iso());
			if (!userId) return false;
			await users.markVerified(userId, this.#iso());
			return true;
		});
	}

	/** Sends a fresh link to an unverified account. Answers the same whether or not the address is known. */
	async resendVerification(rawEmail: string, request: RequestInfo): Promise<void> {
		this.#throttleRequest('resend', request);
		const email = emailSchema.safeParse(rawEmail);
		if (!email.success) return;
		const { users } = this.deps.repos;
		const user = await users.findByEmail(email.data);
		if (!user || user.emailVerifiedAt) return;
		await users.expireTokens(user.id, 'verify', this.#iso());
		this.#mailVerification(user, await this.#issueToken(user.id, 'verify', VERIFY_TTL_MS), request);
	}

	/** Mails a reset link to a verified account. Answers the same whether or not the address is known. */
	async forgotPassword(rawEmail: string, request: RequestInfo): Promise<void> {
		this.#throttleRequest('forgot', request);
		const email = emailSchema.safeParse(rawEmail);
		if (!email.success) return;
		const { users } = this.deps.repos;
		const user = await users.findByEmail(email.data);
		if (!user?.email || !user.emailVerifiedAt) return;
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
			// A reset link proves control of the address.
			await users.markVerified(userId, this.#iso());
			await this.options.sessions.destroyAll(userId);
			await this.options.revokeGrants(userId);
		});
	}

	/** Removes accounts that never verified their address, and expired sessions and tokens. */
	async sweep(): Promise<void> {
		const { users } = this.deps.repos;
		const cutoff = new Date(this.#clock() - UNVERIFIED_MAX_AGE_MS).toISOString();
		for (const id of await users.unverifiedBefore(cutoff)) {
			await transaction(this.deps.db, () => users.deleteWithPersonalTeam(id));
		}
		await this.options.sessions.purge();
		await users.purgeTokens(this.#iso());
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

	#mailVerification(user: UserRecord, token: string, { baseUrl, next }: RequestInfo) {
		const query = next && next !== '/' ? `?next=${encodeURIComponent(next)}` : '';
		if (!user.email) return;
		this.#send({
			to: user.email,
			subject: 'Confirm your email for Briefline',
			text: `Hi ${user.name},\n\nConfirm your email address to finish creating your Briefline account:\n${baseUrl}/verify-email/${token}${query}\n\nThe link works once and expires in 24 hours. If you did not sign up, ignore this message.\n`
		});
	}

	#mailAlreadyRegistered(user: UserRecord, { baseUrl }: RequestInfo) {
		if (!user.email) return;
		this.#send({
			to: user.email,
			subject: 'Someone tried to sign up with your Briefline address',
			text: `Hi ${user.name},\n\nSomeone tried to create a Briefline account with your email address, which already has one. Nothing changed. Log in at ${baseUrl}/login, or reset your password at ${baseUrl}/forgot-password if you forgot it.\n\nIf this was not you, ignore this message.\n`
		});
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
