# Changelog

## [Unreleased]

### Fixed

- A change no longer reports success while the database silently discards it when an activity or inbox update fails.
- Concurrent edits no longer fail with a server error from database deadlocks (for example archiving an epic while its tasks are edited).
- Two parallel ownership transfers (or other team changes) can no longer leave a team with two owners.
- Agent presence survives a server restart.
- Two users with the same display name, or running the same agent name, no longer hide each other's activity or share inbox acknowledgements.
- Names reserved for internal actors (`ticket-sync`, `seed`, `dashboard`) can no longer be chosen as a user name, and no name grants the ticket sync its privileges.
- Starting a task can no longer slip through while a question is being added or specs are being changed on its epic.
