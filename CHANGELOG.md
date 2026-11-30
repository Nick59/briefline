# Changelog

## [Unreleased]

### Fixed

- A change no longer reports success while the database silently discards it when an activity or inbox update fails.
- Concurrent edits no longer fail with a server error from database deadlocks (for example archiving an epic while its tasks are edited).
