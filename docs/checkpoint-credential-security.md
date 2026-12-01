# Checkpoint credential security

## Purpose

A patrol scan must prove possession of a checkpoint-specific secret, not merely knowledge of a checkpoint ID. The credential is independent of the guard's authenticated account and is bound server-side to the exact owner, site and checkpoint.

## Current API foundation

- A site supervisor provisions or rotates a checkpoint credential with
  `POST /api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/credential`.
- The endpoint returns a 256-bit random base64url credential once. The raw value must be written to the NFC tag's NDEF payload or encoded into a QR label immediately. It cannot be recovered from the database.
- Only a SHA-256 hash is persisted. Rotating a credential revokes all previously active credentials for that checkpoint.
- Scan requests use
  `POST /api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/scan`
  with `{ "credential": "...", "method": "NFC" }` or `{ "credential": "...", "method": "QR" }`.
- The server validates the credential against the exact site and checkpoint before recording the scan. The authenticated user remains the actor in the activity log, and the scan method is recorded.
- A guard cannot provision or rotate credentials. The assigned-site role policy restricts that action to site supervisors.

## Operational safeguards

1. Provision tags only after confirming the physical checkpoint location.
2. Never print, email, log, or store the raw credential in ordinary application state. Treat a QR label as a bearer secret; place it where only an authorised guard can reach it.
3. If a tag is lost, replaced, or suspected copied, rotate its credential. The previous token becomes invalid immediately.
4. NFC tag UIDs alone are not accepted as proof. NFC tags can be cloned; a secret NDEF payload raises the bar but does not make cloning impossible.
5. QR is the fallback for devices without Web NFC support. Both methods use the same credential validation.
6. Keep incident reporting independent from checkpoint scanning. A guard must still be able to report an incident if a tag, camera, NFC reader, or network is unavailable.

## Rollout status and prerequisites

This commit adds the database schema, additive migration, credential rotation/verification service, and assigned-site API enforcement. The guard-facing NFC/QR reader and supervisor provisioning interface still need to be connected before operational use. The public demo preview has no operational database and cannot exercise this flow.

Migration `0013_checkpoint_credentials.sql` has **not** been applied to any database. Do not deploy this flow to a live site until the migration is reviewed, a verified database backup exists, the UI is connected, and cross-site/revocation tests pass.
