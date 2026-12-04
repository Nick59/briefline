export class DomainError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code: string
	) {
		super(message);
	}
}

export class NotFoundError extends DomainError {
	constructor(entity: string, id: string) {
		super(`${entity} '${id}' was not found`, 404, 'not_found');
	}
}

export class ForbiddenError extends DomainError {
	constructor(message: string) {
		super(message, 403, 'forbidden');
	}
}

export class ConflictError extends DomainError {
	constructor(message: string) {
		super(message, 409, 'conflict');
	}
}

export class InvalidInputError extends DomainError {
	constructor(message: string) {
		super(message, 400, 'invalid_input');
	}
}

export class OpenQuestionsError extends DomainError {
	constructor(epicKey: string, open: number) {
		super(
			`Epic ${epicKey} has ${open} open ${open === 1 ? 'question' : 'questions'}. Answer or ignore them before starting a task (get_epic).`,
			409,
			'open_questions'
		);
	}
}

export class SpecsNotApprovedError extends DomainError {
	constructor(epicKey: string) {
		super(
			`Epic ${epicKey} specs are not approved. Have a person review and approve specs in the epic's Specs header before starting a task.`,
			409,
			'specs_not_approved'
		);
	}
}

export class EpicHasOpenTasksError extends DomainError {
	constructor(epicKey: string, open: number) {
		super(
			`Epic ${epicKey} has ${open} unfinished ${open === 1 ? 'task' : 'tasks'}. Pass force: true to cancel them and archive the epic.`,
			409,
			'epic_has_open_tasks'
		);
	}
}

export class TaskBlockedError extends DomainError {
	constructor(taskKey: string, reason: string | null) {
		super(
			`Task ${taskKey} is blocked${reason ? `: ${reason}` : ''}. A person must unblock it in the Briefline UI before its stages can change.`,
			409,
			'task_blocked'
		);
	}
}

export class UnauthenticatedError extends DomainError {
	constructor(message = 'Sign in to continue') {
		super(message, 401, 'unauthenticated');
	}
}

export class TooManyAttemptsError extends DomainError {
	constructor() {
		super('Too many attempts. Try again in a few minutes.', 429, 'too_many_attempts');
	}
}

export class InvalidCredentialsError extends DomainError {
	constructor() {
		super('Wrong email or password', 401, 'invalid_credentials');
	}
}

/** The address of a signup link got an account before the link was used. */
export class AccountExistsError extends DomainError {
	constructor() {
		super('An account with this email address already exists', 409, 'account_exists');
	}
}

/** An invite link that is unknown, expired, revoked or used up: one answer for all, so a link reveals nothing. */
export class InviteInvalidError extends DomainError {
	constructor() {
		super('This invite link is no longer valid', 410, 'invite_invalid');
	}
}
