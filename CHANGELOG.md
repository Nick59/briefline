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
- Uploading an image while another item is deleted no longer risks losing the new file; orphaned files are removed once an hour old.
- Verifying an email while the same address is being signed up again no longer deletes the verified account.
- Deleting a ticketing connection while a project links it, moving a project or deleting a team that changed meanwhile, now answer a clear 409 instead of a server error.
- Text containing a null character is rejected with a validation error instead of a server error.
