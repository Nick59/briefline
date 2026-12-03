import type { DatabaseSync } from 'node:sqlite';

export type Migration = string | ((db: DatabaseSync) => void);

export const MIGRATIONS: Migration[] = [
	`
	CREATE TABLE projects (
		id TEXT PRIMARY KEY,
		key TEXT NOT NULL UNIQUE,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		ticketing TEXT,
		epic_seq INTEGER NOT NULL DEFAULT 0,
		task_seq INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);

	CREATE TABLE epics (
		id TEXT PRIMARY KEY,
		project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
		key TEXT NOT NULL UNIQUE,
		title TEXT NOT NULL,
		summary TEXT NOT NULL DEFAULT '',
		external_ref TEXT,
		target_date TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE INDEX epics_project ON epics(project_id);

	CREATE TABLE phases (
		id TEXT PRIMARY KEY,
		epic_id TEXT NOT NULL REFERENCES epics(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		position INTEGER NOT NULL,
		start_date TEXT,
		end_date TEXT,
		status TEXT NOT NULL DEFAULT 'todo',
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE INDEX phases_epic ON phases(epic_id, position);

	CREATE TABLE tasks (
		id TEXT PRIMARY KEY,
		epic_id TEXT NOT NULL REFERENCES epics(id) ON DELETE CASCADE,
		phase_id TEXT REFERENCES phases(id) ON DELETE SET NULL,
		key TEXT NOT NULL UNIQUE,
		title TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		summary TEXT NOT NULL DEFAULT '',
		priority TEXT NOT NULL DEFAULT 'medium',
		assignee TEXT,
		dev_status TEXT NOT NULL DEFAULT 'todo',
		test_status TEXT NOT NULL DEFAULT 'todo',
		deploy_status TEXT NOT NULL DEFAULT 'todo',
		external_ref TEXT,
		position INTEGER NOT NULL,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE INDEX tasks_epic ON tasks(epic_id, position);

	CREATE TABLE specs (
		id TEXT PRIMARY KEY,
		epic_id TEXT NOT NULL REFERENCES epics(id) ON DELETE CASCADE,
		task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		kind TEXT NOT NULL DEFAULT 'spec',
		content TEXT NOT NULL DEFAULT '',
		brief TEXT,
		position INTEGER NOT NULL,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE INDEX specs_owner ON specs(epic_id, task_id, position);

	CREATE TABLE activity (
		id TEXT PRIMARY KEY,
		project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
		epic_id TEXT,
		task_id TEXT,
		actor TEXT NOT NULL,
		action TEXT NOT NULL,
		message TEXT NOT NULL,
		data TEXT NOT NULL DEFAULT '{}',
		created_at TEXT NOT NULL
	);
	CREATE INDEX activity_project ON activity(project_id, created_at);
	CREATE INDEX activity_epic ON activity(epic_id, created_at);

	CREATE TABLE sync_jobs (
		id TEXT PRIMARY KEY,
		project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
		epic_id TEXT,
		task_id TEXT,
		provider TEXT NOT NULL,
		operation TEXT NOT NULL,
		payload TEXT NOT NULL DEFAULT '{}',
		status TEXT NOT NULL DEFAULT 'pending',
		attempts INTEGER NOT NULL DEFAULT 0,
		last_error TEXT,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE INDEX sync_jobs_status ON sync_jobs(status, created_at);
	CREATE INDEX sync_jobs_epic ON sync_jobs(epic_id, created_at);
	`,
	migrateToTicketingConnections,
	removePhases,
	`ALTER TABLE ticketing_connections ADD COLUMN headers_ciphertext TEXT;`,
	addProjectSpecs,
	`
	CREATE TABLE epic_questions (
		id TEXT PRIMARY KEY,
		epic_id TEXT NOT NULL REFERENCES epics(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		question TEXT NOT NULL,
		context TEXT,
		options TEXT,
		status TEXT NOT NULL DEFAULT 'open',
		answer TEXT,
		asked_by TEXT NOT NULL,
		answered_by TEXT,
		created_at TEXT NOT NULL,
		answered_at TEXT
	);
	CREATE INDEX epic_questions_epic ON epic_questions(epic_id, position);
	`,
	`
	ALTER TABLE activity ADD COLUMN seq INTEGER;
	UPDATE activity SET seq = rowid;
	CREATE UNIQUE INDEX activity_seq ON activity(seq);
	CREATE TABLE activity_counter (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		value INTEGER NOT NULL
	);
	INSERT INTO activity_counter (id, value) SELECT 1, COALESCE(MAX(seq), 0) FROM activity;
	CREATE TABLE activity_cursors (
		actor TEXT NOT NULL,
		scope TEXT NOT NULL,
		cursor TEXT NOT NULL,
		updated_at TEXT NOT NULL,
		PRIMARY KEY (actor, scope)
	);
	`,
	`
	CREATE TABLE user_profile (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		name TEXT NOT NULL,
		role TEXT NOT NULL,
		role_other TEXT,
		coding_level TEXT NOT NULL,
		language TEXT,
		updated_at TEXT NOT NULL
	);
	`,
	`
	ALTER TABLE projects ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
	UPDATE projects SET position = (
		SELECT COUNT(*) FROM projects other WHERE other.name < projects.name
			OR (other.name = projects.name AND other.id < projects.id)
	);
	`,
	`
	CREATE TABLE agent_presence (
		actor TEXT PRIMARY KEY,
		last_seen_at TEXT NOT NULL,
		transport TEXT NOT NULL
	);
	`,
	`
	CREATE TABLE question_messages (
		id TEXT PRIMARY KEY,
		question_id TEXT NOT NULL REFERENCES epic_questions(id) ON DELETE CASCADE,
		author TEXT NOT NULL,
		body TEXT NOT NULL,
		created_at TEXT NOT NULL
	);
	CREATE INDEX question_messages_question ON question_messages(question_id, created_at);
	`,
	`
	CREATE TABLE agent_sessions (
		id TEXT PRIMARY KEY,
		actor TEXT NOT NULL,
		client_name TEXT,
		client_version TEXT,
		summary TEXT,
		started_at TEXT NOT NULL,
		last_seen_at TEXT NOT NULL,
		ended_at TEXT
	);
	CREATE INDEX agent_sessions_started ON agent_sessions(started_at);
	ALTER TABLE activity ADD COLUMN session_id TEXT;
	CREATE INDEX activity_session ON activity(session_id, seq);
	`,
	`
	CREATE TABLE task_comments (
		id TEXT PRIMARY KEY,
		task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
		author TEXT NOT NULL,
		body TEXT NOT NULL,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE INDEX task_comments_task ON task_comments(task_id, created_at);
	`,
	`
	ALTER TABLE task_comments ADD COLUMN author_kind TEXT NOT NULL DEFAULT 'agent';
	UPDATE task_comments SET author_kind = 'human'
	WHERE author IN ('dashboard', 'seed') OR author = (SELECT name FROM user_profile WHERE id = 1);
	`,
	`
	CREATE TABLE attachments (
		id TEXT PRIMARY KEY,
		project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
		task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
		spec_id TEXT REFERENCES specs(id) ON DELETE CASCADE,
		filename TEXT NOT NULL,
		mime TEXT NOT NULL,
		size INTEGER NOT NULL,
		sha256 TEXT NOT NULL,
		uploaded_by TEXT NOT NULL,
		created_at TEXT NOT NULL
	);
	CREATE INDEX attachments_project ON attachments(project_id);
	CREATE INDEX attachments_task ON attachments(task_id);
	CREATE INDEX attachments_spec ON attachments(spec_id);
	`,
	`
	ALTER TABLE tasks ADD COLUMN cancelled_at TEXT;
	`,
	`
	ALTER TABLE epics ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
	UPDATE epics SET position = (
		SELECT COUNT(*) FROM epics other WHERE other.project_id = epics.project_id
			AND (other.created_at < epics.created_at
				OR (other.created_at = epics.created_at AND other.id < epics.id))
	);
	DROP INDEX epics_project;
	CREATE INDEX epics_project ON epics(project_id, position);
	`,
	`
	ALTER TABLE epics ADD COLUMN specs_approved_at TEXT;
	ALTER TABLE epics ADD COLUMN specs_approved_by TEXT;
	CREATE TRIGGER specs_approval_insert AFTER INSERT ON specs WHEN NEW.epic_id IS NOT NULL
	BEGIN
		UPDATE epics SET specs_approved_at = NULL, specs_approved_by = NULL WHERE id = NEW.epic_id;
	END;
	CREATE TRIGGER specs_approval_delete AFTER DELETE ON specs WHEN OLD.epic_id IS NOT NULL
	BEGIN
		UPDATE epics SET specs_approved_at = NULL, specs_approved_by = NULL WHERE id = OLD.epic_id;
	END;
	CREATE TRIGGER specs_approval_update AFTER UPDATE OF content, title, kind, epic_id, task_id ON specs
	WHEN OLD.content IS NOT NEW.content OR OLD.title IS NOT NEW.title OR OLD.kind IS NOT NEW.kind
		OR OLD.epic_id IS NOT NEW.epic_id OR OLD.task_id IS NOT NEW.task_id
	BEGIN
		UPDATE epics SET specs_approved_at = NULL, specs_approved_by = NULL WHERE id IN (OLD.epic_id, NEW.epic_id);
	END;
	`,
	`
	CREATE TABLE ticket_comments (
		comment_id TEXT NOT NULL,
		connection_id TEXT NOT NULL REFERENCES ticketing_connections(id) ON DELETE CASCADE,
		ticket_key TEXT NOT NULL,
		remote_id TEXT NOT NULL,
		PRIMARY KEY (comment_id, connection_id, ticket_key)
	);
	`,
	`
	ALTER TABLE projects ADD COLUMN ticketing_auto_pull INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE projects ADD COLUMN ticketing_pull_minutes INTEGER NOT NULL DEFAULT 10;
	`,
	`
	CREATE TABLE spec_versions (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		spec_id TEXT NOT NULL REFERENCES specs(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		content TEXT NOT NULL,
		created_at TEXT NOT NULL
	);
	CREATE INDEX spec_versions_spec ON spec_versions(spec_id, id);
	CREATE TRIGGER spec_versions_capture AFTER UPDATE OF content ON specs WHEN OLD.content IS NOT NEW.content
	BEGIN
		INSERT INTO spec_versions (spec_id, title, content, created_at) VALUES (OLD.id, OLD.title, OLD.content, OLD.updated_at);
	END;
	`,
	`
	DROP TRIGGER IF EXISTS specs_approval_insert;
	DROP TRIGGER IF EXISTS specs_approval_delete;
	DROP TRIGGER IF EXISTS specs_approval_update;
	`,
	`
	CREATE TABLE inbox (
		id INTEGER PRIMARY KEY,
		task_id TEXT UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
		epic_id TEXT UNIQUE REFERENCES epics(id) ON DELETE CASCADE,
		since_seq INTEGER NOT NULL,
		last_seq INTEGER NOT NULL,
		flagged_at TEXT NOT NULL,
		CHECK ((task_id IS NULL) != (epic_id IS NULL))
	);
	CREATE TABLE inbox_acks (
		item_id INTEGER NOT NULL REFERENCES inbox(id) ON DELETE CASCADE,
		agent TEXT NOT NULL,
		acked_seq INTEGER NOT NULL,
		acked_at TEXT NOT NULL,
		PRIMARY KEY (item_id, agent)
	);
	DROP TABLE activity_cursors;
	ALTER TABLE agent_sessions ADD COLUMN repo TEXT;
	ALTER TABLE agent_sessions ADD COLUMN name TEXT;
	ALTER TABLE agent_sessions ADD COLUMN role TEXT;
	CREATE TABLE session_cursors (
		session_id TEXT PRIMARY KEY,
		seq INTEGER NOT NULL
	);
	`,
	'ALTER TABLE epics ADD COLUMN archived_at TEXT;',
	'ALTER TABLE projects DROP COLUMN ticketing_post_comments;',
	`
	CREATE TABLE ticket_description_hashes (
		task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
		connection_id TEXT NOT NULL REFERENCES ticketing_connections(id) ON DELETE CASCADE,
		ticket_key TEXT NOT NULL,
		hash TEXT NOT NULL,
		PRIMARY KEY (task_id, connection_id, ticket_key)
	);
	`,
	`
	ALTER TABLE tasks ADD COLUMN blocked_at TEXT;
	ALTER TABLE tasks ADD COLUMN blocked_by TEXT;
	ALTER TABLE tasks ADD COLUMN block_reason TEXT;
	`,
	`
	CREATE TABLE artifact_docs (
		spec_id TEXT NOT NULL REFERENCES specs(id) ON DELETE CASCADE,
		collection TEXT NOT NULL,
		doc_id TEXT NOT NULL,
		data TEXT NOT NULL,
		updated_at TEXT NOT NULL,
		PRIMARY KEY (spec_id, collection, doc_id)
	);
	`,
	`
	CREATE TABLE spec_shares (
		spec_id TEXT PRIMARY KEY REFERENCES specs(id) ON DELETE CASCADE,
		token TEXT NOT NULL UNIQUE,
		created_at TEXT NOT NULL
	);
	`
];

const LEGACY_PROJECT_FIELDS: Record<string, string[]> = {
	plane: ['projectId'],
	github: ['repo'],
	jira: ['doneStatus']
};

const LEGACY_LABELS: Record<string, string> = {
	github: 'GitHub',
	jira: 'Jira',
	linear: 'Linear',
	plane: 'Plane',
	webhook: 'Webhook',
	'dry-run': 'Dry run'
};

function hostOf(value: string | undefined): string | undefined {
	if (!value) return undefined;
	try {
		return new URL(value).host;
	} catch {
		return undefined;
	}
}

/**
 * Connections replace the per-project provider settings. Projects with identical connection-level
 * settings share one connection; project-level fields move to the project's ticketing target.
 * Secrets stay in the environment: a connection without a stored secret falls back to it.
 */
function migrateToTicketingConnections(db: DatabaseSync) {
	db.exec(`
		CREATE TABLE ticketing_connections (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			provider TEXT NOT NULL,
			settings TEXT NOT NULL DEFAULT '{}',
			secret_ciphertext TEXT,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);
		ALTER TABLE projects ADD COLUMN ticketing_connection_id TEXT REFERENCES ticketing_connections(id) ON DELETE RESTRICT;
		ALTER TABLE projects ADD COLUMN ticketing_target TEXT NOT NULL DEFAULT '{}';
		ALTER TABLE projects ADD COLUMN status_mapping TEXT NOT NULL DEFAULT '{}';
		ALTER TABLE projects ADD COLUMN ticketing_auto_sync INTEGER NOT NULL DEFAULT 1;
		ALTER TABLE projects ADD COLUMN ticketing_post_comments INTEGER NOT NULL DEFAULT 1;
		ALTER TABLE sync_jobs ADD COLUMN message TEXT;
		CREATE INDEX projects_ticketing_connection ON projects(ticketing_connection_id);
	`);

	const rows = db
		.prepare('SELECT id, ticketing FROM projects WHERE ticketing IS NOT NULL')
		.all() as { id: string; ticketing: string }[];
	const connections = new Map<string, string>();
	const names = new Set<string>();
	const timestamp = new Date().toISOString();

	for (const row of rows) {
		let legacy: {
			provider?: string;
			settings?: Record<string, string>;
			autoSync?: boolean;
			postComments?: boolean;
		};
		try {
			legacy = JSON.parse(row.ticketing);
		} catch {
			continue;
		}
		if (!legacy?.provider) continue;

		const projectFields = LEGACY_PROJECT_FIELDS[legacy.provider] ?? [];
		const settings = legacy.settings ?? {};
		const connectionSettings = Object.fromEntries(
			Object.entries(settings).filter(([name]) => !projectFields.includes(name))
		);
		const target = Object.fromEntries(
			Object.entries(settings).filter(([name]) => projectFields.includes(name))
		);

		const fingerprint = JSON.stringify([
			legacy.provider,
			Object.entries(connectionSettings).sort()
		]);
		let connectionId = connections.get(fingerprint);
		if (!connectionId) {
			connectionId = crypto.randomUUID();
			const label = LEGACY_LABELS[legacy.provider] ?? legacy.provider;
			const detail =
				connectionSettings.workspaceSlug ??
				connectionSettings.workspace ??
				hostOf(connectionSettings.baseUrl) ??
				hostOf(connectionSettings.url);
			const base = detail ? `${label} (${detail})` : label;
			let name = base;
			for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
			names.add(name);
			db.prepare(
				`INSERT INTO ticketing_connections (id, name, provider, settings, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?)`
			).run(
				connectionId,
				name,
				legacy.provider,
				JSON.stringify(connectionSettings),
				timestamp,
				timestamp
			);
			connections.set(fingerprint, connectionId);
		}

		db.prepare(
			`UPDATE projects SET ticketing_connection_id = ?, ticketing_target = ?,
			 ticketing_auto_sync = ?, ticketing_post_comments = ? WHERE id = ?`
		).run(
			connectionId,
			JSON.stringify(target),
			legacy.autoSync === false ? 0 : 1,
			legacy.postComments === false ? 0 : 1,
			row.id
		);
	}
}

/**
 * SQLite cannot drop a column that carries a foreign key, so tasks is rebuilt. The runner turns
 * foreign keys off around migrations so that replacing tasks does not cascade into specs.
 */
function removePhases(db: DatabaseSync) {
	db.exec(`
		CREATE TABLE tasks_new (
			id TEXT PRIMARY KEY,
			epic_id TEXT NOT NULL REFERENCES epics(id) ON DELETE CASCADE,
			key TEXT NOT NULL UNIQUE,
			title TEXT NOT NULL,
			description TEXT NOT NULL DEFAULT '',
			summary TEXT NOT NULL DEFAULT '',
			priority TEXT NOT NULL DEFAULT 'medium',
			assignee TEXT,
			dev_status TEXT NOT NULL DEFAULT 'todo',
			test_status TEXT NOT NULL DEFAULT 'todo',
			deploy_status TEXT NOT NULL DEFAULT 'todo',
			external_ref TEXT,
			position INTEGER NOT NULL,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);
		INSERT INTO tasks_new (id, epic_id, key, title, description, summary, priority, assignee,
			dev_status, test_status, deploy_status, external_ref, position, created_at, updated_at)
		SELECT id, epic_id, key, title, description, summary, priority, assignee,
			dev_status, test_status, deploy_status, external_ref, position, created_at, updated_at
		FROM tasks;
		DROP TABLE tasks;
		ALTER TABLE tasks_new RENAME TO tasks;
		CREATE INDEX tasks_epic ON tasks(epic_id, position);
		DROP TABLE phases;
	`);
}

/**
 * Specs can belong to a project, so epic_id becomes nullable and the table is rebuilt. Existing
 * specs keep their owners and start as not viewed.
 */
function addProjectSpecs(db: DatabaseSync) {
	db.exec(`
		CREATE TABLE specs_new (
			id TEXT PRIMARY KEY,
			epic_id TEXT REFERENCES epics(id) ON DELETE CASCADE,
			project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
			task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
			title TEXT NOT NULL,
			kind TEXT NOT NULL DEFAULT 'spec',
			content TEXT NOT NULL DEFAULT '',
			brief TEXT,
			position INTEGER NOT NULL,
			viewed_at TEXT,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL,
			CHECK (epic_id IS NOT NULL OR project_id IS NOT NULL)
		);
		INSERT INTO specs_new (id, epic_id, task_id, title, kind, content, brief, position, created_at, updated_at)
		SELECT id, epic_id, task_id, title, kind, content, brief, position, created_at, updated_at
		FROM specs;
		DROP TABLE specs;
		ALTER TABLE specs_new RENAME TO specs;
		CREATE INDEX specs_owner ON specs(epic_id, task_id, position);
		CREATE INDEX specs_project ON specs(project_id, position);
	`);
}
