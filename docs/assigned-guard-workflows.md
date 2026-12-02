# Assigned Guard and Site Supervisor Workflows

## Site-scoped access

Assigned staff authenticate with Firebase. The server resolves the authenticated UID, active organisation membership, active site assignment, role and exact site primary key. The client does not submit an owner UID or select an arbitrary operational site. Staff assigned to more than one site choose the active site in the portal; switching sites changes the site-scoped API path.

## Guard workflows

- Verify a checkpoint using its provisioned NFC credential or QR fallback.
- Submit an incident independently of checkpoint scanning.
- Submit a shift pass-down containing the shift window, outgoing/incoming personnel details, key and radio counts, equipment notes, standing orders, vehicle mileage (optional) and outstanding hazards.
- Review recent site handovers and the acknowledgement status.

The server assigns the incident actor from the authenticated token, sets incident status to OPEN, and records activity. Pass-down creation is site-scoped and its audit event records the authenticated actor.

## Site Supervisor workflows

In addition to the assigned Guard workflows, a site supervisor can:
- Resolve an incident with a required resolution note.
- Acknowledge a submitted shift handover. Acknowledgement is conditional on the handover still being unacknowledged and is recorded in the activity log.
- Review the outstanding hazards recorded in handovers before acknowledging them.

The supervisor portal includes the assigned site's vehicle register. Supervisors can register vehicles with private photos, change registration status, manage temporary approvals and review movements. The server checks the `vehicle_manage` capability for the full register and each photo read. Gatehouse users retain plate search and movement recording.

Gatehouse visitor forms keep entered details until check-in is confirmed. Check-out removes the visitor from the on-site list after the server accepts it.

The PostgreSQL CI job starts a disposable database from the Drizzle schema. It exercises photo storage and site isolation, checkpoint credential rotation, and duplicate suppression during alert escalation. Pilot acceptance still requires authenticated HTTP checks, device tests, and migration rehearsal on a backed-up copy of the target database.

The acknowledgement endpoint requires the pass_down_acknowledge capability. A Guard cannot acknowledge a handover by changing client-side state or calling the endpoint directly.

## API routes

- GET /api/ops/organisations/:companyId/sites/:sitePk/workspace
- POST /api/ops/organisations/:companyId/sites/:sitePk/pass-downs
- POST /api/ops/organisations/:companyId/sites/:sitePk/pass-downs/:passDownId/acknowledge
- POST /api/ops/organisations/:companyId/sites/:sitePk/incidents
- PATCH /api/ops/organisations/:companyId/sites/:sitePk/incidents/:incidentId/resolve

All routes require Firebase authentication and resolve site access server-side. Workspace responses for assigned staff contain only records for the assigned site.

## Operational limitations

- This workflow records a handover and supervisor acknowledgement; it does not yet replace a full shift roster or clock-in/out process.
- Guard names and callsigns entered into a handover are handover details, not proof of identity. The authenticated submitter is recorded separately in the audit log.
- The current handover form does not enforce that keys/radios marked accounted for were physically inspected. Supervisors must verify them at the post.
- Incident reports are saved in browser storage, scoped by reporter, company and site. Sync requires the same signed-in reporter and a current site assignment. Reports stay queued until the server confirms receipt. Rejected reports remain on the device for supervisor follow-up.
- Keep the portal available on the reporting device. Browser storage can be cleared and is readable by anyone with access to that browser profile. Offline handover submission and cold-start offline access still require pilot validation.
- Live Firebase/PostgreSQL end-to-end testing and on-device pilot testing remain required before operational rollout.

## Offline checkpoint scans

An already-open assigned portal saves scans locally until the server verifies
them. The queue is scoped to the signed-in account and selected site. Pending
scans include the tag credential, so use a managed phone with a screen lock
and protect its browser storage. Successfully uploaded scans are removed.
Rejected scans keep a local receipt without the credential. Tell the supervisor
about any rejection and repeat the scan if possible.

On sync, the server checks the current assignment and tag credential, accepts
client-reported scan times up to 24 hours old, and deduplicates retries.
An older scan appears in history without replacing the checkpoint's most recent
verification. The phone's reported time is not independently verified.
