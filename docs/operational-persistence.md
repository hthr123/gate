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

## Authorisation boundary

These routes retain the existing per-user `owner_uid` model. They do not grant access based solely on company membership or client membership. Company-wide operational access must not be enabled until the relevant read and write paths consistently enforce company, client, site assignment and role permissions.
