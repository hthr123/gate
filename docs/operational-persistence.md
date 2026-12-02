# Watchpost operational persistence API

All routes require a verified Firebase bearer token. The server obtains the owner UID from the verified token; request bodies must not be used to select an owner.

## Workspace hydration and restore

- `GET /api/ops/workspace` returns the caller's owner-scoped operational workspace.
- `POST /api/ops/bootstrap` initializes a workspace or deliberately restores a backup. A restore with `reset: true` replaces the caller's existing operational records; callers should only invoke it after an explicit user restore action.

## Visitor management

- `POST /api/ops/visitors` creates or updates a visitor record, including check-in, check-out and denied-entry status. The record's site must belong to the authenticated user.

## Shift handovers

- `POST /api/ops/pass-downs` saves a shift handover/pass-down record. The record's site must belong to the authenticated user.

## Armory records

- `POST /api/ops/armory/weapons` creates or updates a weapon inventory record, including registration and issue/return state. The weapon's site must belong to the authenticated user, and an issued weapon must reference a guard assigned to that same site. Serial numbers are unique within an owner's inventory. Ballistics verification cannot be self-certified through ordinary inventory updates.
- `POST /api/ops/armory/handovers` appends an armory handover record. The record's site must belong to the authenticated user.

## Critical alert escalation

Set `WATCHPOST_ALERT_ESCALATION=true` on a PostgreSQL-backed deployment to enable the worker. It runs every 30 seconds and records a site activity event for each critical alert that remains active five minutes after its server-side creation. It runs in bounded batches and uses PostgreSQL row locks and a unique activity identifier to prevent duplicate events across instances. The demo flag disables the worker.

Assigned site supervisors can acknowledge active alerts and see recent escalation history in their portal. The escalation event is an in-app audit record. Email, SMS and push delivery require a separate notification integration. Before pilot use, verify the worker against an isolated database with sample alerts, including concurrent workers, acknowledgement before the deadline and restart after escalation.

## Authorisation boundary

These routes retain the existing per-user `owner_uid` model. They do not grant access based solely on company membership or client membership. Company-wide operational access must not be enabled until the relevant read and write paths consistently enforce company, client, site assignment and role permissions.


## Patrol checkpoint deadlines

Set `WATCHPOST_PATROL_ALERTS=true` to check checkpoint deadlines every 30
seconds. The worker only checks explicit checkpoints on routes linked to guards
with active, dated shifts. For each checkpoint, the interval starts at the
later of coverage start or the most recent verified site scan. A checkpoint
with no earlier scan gets its first deadline from coverage start.

The worker saves one high-priority in-app alert per missed deadline. A later
scan starts the next interval. Supervisors review and acknowledge previous
misses even if a later scan arrives. When escalation is also enabled, an
unacknowledged patrol alert generates an in-app escalation after five minutes.
This monitors checkpoint coverage for the site. Per-guard completion is a
separate workflow. Both workers are disabled in the public demo.
