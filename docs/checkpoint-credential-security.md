# Checkpoint credential security and operating guide

## What is now connected

- A supervisor/owner opens Checkpoints and chooses **Secure tag** beside a checkpoint.
- The server generates a 256-bit random credential, stores only its SHA-256 hash and revokes any previous active credential for that checkpoint.
- The UI displays the raw credential once and creates a QR label containing a Watchpost payload bound to the exact site and checkpoint.
- On supported Android browsers over HTTPS, **Write NFC tag** writes the same credential into an NFC text record. Otherwise download the QR label as the fallback.
- The authenticated patrol scanner can read an NFC text record using Web NFC. QR scanning supports the live rear-camera preview on browsers exposing `BarcodeDetector` and camera access. If unsupported or permission is denied, operators can paste the decoded Watchpost payload.
- The scanner submits the credential and scan method to the server. The server validates the credential against the exact owner, site and checkpoint before recording the scan.
- The authenticated user is recorded as the activity actor. The selected guard is currently a UI attribution field and is not accepted as proof of identity.
- The former owner-workspace endpoint that accepted arbitrary checkpoint objects has been disabled with HTTP 410. The demo-only quick scan remains local simulation and is hidden outside demo mode.

## Important security notes

- A valid tag proves possession of the secret, not physical presence. NFC tags and QR labels can be copied; rotate a tag immediately if lost or suspected copied.
- Keep labels where only authorised guards can access them. Treat QR printouts, NFC payloads and copied secrets as bearer credentials.
- Rotating a credential invalidates the prior credential immediately.
- Web NFC requires browser/device support, NFC enabled, permission and a secure HTTPS origin.
- Live QR decoding depends on HTTPS, camera permission and browser `BarcodeDetector` support. The manual payload field remains the compatibility fallback.
- Incident reporting remains independent from checkpoint scanning. A failed tag read must never prevent an incident report.

## Rollout status

The owner workspace has secure tag provisioning and credential-verified scanning. Assigned-site guards and supervisors are now routed to a dedicated mobile-friendly Guard portal with checkpoint scanning through the exact assigned-site endpoint and an independent incident-report form. The authenticated user is the actor recorded by the server; the portal does not let a guard choose or impersonate another officer. The new database migration `0013_checkpoint_credentials.sql` is still additive and has **not** been applied to any database.

The public preview is demo-only and cannot exercise the live database workflow.

Do not use this workflow operationally until migration review, verified backup, explicit migration approval, live Firebase/PostgreSQL integration tests, NFC device tests, revocation tests and cross-site rejection tests are complete.
