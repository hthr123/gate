# Site assignment administration

Watchpost now has an administrative API for recording which existing, verified application users are assigned to a company site.

## Endpoints

- `GET /api/organisations/:companyId/site-assignments` — lists assignments for company sites.
- `POST /api/organisations/:companyId/sites/:sitePk/assignments` — assigns an existing Firebase user by verified email. The route uses the immutable database `sitePk` rather than the display `siteId`, avoiding ambiguity where different site owners happen to reuse a site identifier. The role must be `site_supervisor` or `guard`.
- `DELETE /api/organisations/:companyId/site-assignments/:assignmentId` — revokes an active assignment without deleting its history row.
- `GET /api/organisations/:companyId/site-assignment-events` — returns the latest 200 assignment/revocation events for company administrators.
- `GET /api/ops/assigned-sites` — returns only the signed-in user's active assigned-site directory metadata (site name, address, company/client labels and role); it does not return operational records.

All endpoints require a Firebase-authenticated caller with an active `company_owner`, `system_admin`, or `operations_manager` membership. The target user must already have a Firebase account and a verified email address. Assignments are unique per site/user pair; assigning the same user again reactivates and updates that assignment. Each assignment and revocation also appends an event containing the actor UID, target UID, role, action and timestamp. The Organisation screen displays the latest 200 events. Event rows are retained when an assignment is revoked; deleting a site or its assignment still cascades its associated events.

## Important access-control boundary

**Site assignments now grant one narrowly scoped read capability, not general operational access.** The new `GET /api/ops/organisations/:companyId/sites/:sitePk/workspace` route resolves the exact site assignment and returns only that site's workspace records, using the resolved data-owner UID plus site ID. It does not accept a caller-supplied owner UID or arbitrary site ID. Guard responses exclude armory inventory and handovers; site supervisors receive those records. The route returns `operationalAccessEnabled: true` for this read capability only. Assignment creation/listing and the assigned-site directory continue to report `operationalAccessEnabled: false` because they do not themselves return operational records.

**Assigned writes are being enabled narrowly, not through the legacy owner-scoped endpoints.** Dedicated endpoints are now available: `POST /api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/scan` and `POST /api/ops/organisations/:companyId/sites/:sitePk/incidents`. Both resolve the exact site primary key and enforce the `checkpoint_scan` or `incident_create` role action. Checkpoint scans update only scan fields on an existing checkpoint, not its configuration. Incident creation always forces `OPEN`, uses a server timestamp, and is insert-only so an assigned user cannot overwrite an existing incident or self-assign it to another guard. Both append an activity record with the site owner's UID as data owner and authenticated Firebase UID as actor. Visitor check-in and check-out are also enabled through dedicated endpoints: `POST /api/ops/organisations/:companyId/sites/:sitePk/visitors/check-in` and `POST /api/ops/organisations/:companyId/sites/:sitePk/visitors/:visitorId/check-out`. The server supplies visitor ID, site, status and timestamps on check-in; checkout updates only a currently `ON_SITE` visitor matching the resolved owner/site pair, so repeat or cross-site checkout fails. Both actions append actor-attributed activity records. Visitor denial/edit workflows and other unimplemented supervisor management operations remain disabled for assigned users. Site supervisors can acknowledge an active alert through `PATCH /api/ops/organisations/:companyId/sites/:sitePk/alerts/:alertId/acknowledge`; this is a one-way `ACTIVE` to `ACKNOWLEDGED` transition on an alert matching the resolved owner/site pair, with an actor-attributed activity entry. Alert content and dismissal are not exposed through this route. Supervisors can also arm or disarm an existing sensor through `PATCH /api/ops/organisations/:companyId/sites/:sitePk/sensors/:sensorId/armed` with a boolean `armed` value. The route changes only that field on a sensor matching the resolved owner/site pair; it cannot create sensors or alter their configuration, and it records the acting supervisor in the activity log. Site supervisors can resolve an existing OPEN or INVESTIGATING incident through `PATCH /api/ops/organisations/:companyId/sites/:sitePk/incidents/:incidentId/resolve`, supplying a required resolution note (maximum 4,000 characters). The endpoint only changes status, resolution note and update timestamp for an incident matching the resolved owner/site pair; it refuses already-resolved or missing incidents and appends an actor-attributed activity entry in the same transaction. A site-supervisor-only `PATCH /api/ops/organisations/:companyId/sites/:sitePk/guards/:guardId/telemetry` endpoint permits bounded updates to guard status, battery, radio signal, last check-in age and map coordinates. It rejects unknown fields, enforces numeric bounds, scopes the target guard to the resolved owner/site pair and records the acting supervisor in the activity log. Guards and supervisors may append constrained `CHECKIN`, `DISPATCH` or `ALERT` activity messages through `POST /api/ops/organisations/:companyId/sites/:sitePk/activity`; the server fixes the actor identity, timestamp and site scope and limits message length. Shift visibility is provided by the assigned-site workspace read and is filtered to the exact resolved site. Assigned-site pass-down submission is enabled with a server-generated timestamp and forced `acknowledged: false`; the authenticated actor is recorded separately in activity history. A separate acknowledgement endpoint is restricted by the role matrix to site supervisors and only changes an unacknowledged handover matching the resolved owner/site pair. Legacy owner endpoints and bootstrap remain owner-scoped.

## Rollout status

- Assignment persistence and company-admin API authorization: implemented on the feature branch.
- Append-only assignment lifecycle events and administrator attribution: implemented; migration `0005_site_assignment_audit.sql` must be applied before using the new audit fields/endpoints.
- Operational activity rows now distinguish the data owner from the acting user through `activity_logs.actor_uid`; migration `0006_activity_actor_audit.sql` backfills legacy rows to their existing owner UID. Current operational writes remain owner-scoped.
- Assignment management UI: implemented in the Organisation screen for company administrators.
- Owner-aware assigned-site context resolver: implemented and used by the assigned-site workspace read route.
- Authenticated assigned-site directory endpoint: implemented; it returns site metadata only and explicitly reports `operationalAccessEnabled: false`.
- Assigned-site operational reads: one exact-site workspace read endpoint is implemented; guard responses omit armory data.
- Assigned-site writes: checkpoint scan, incident creation, supervisor-only incident resolution, active-alert acknowledgement and sensor arming/disarming, visitor check-in/out, pass-down submission, supervisor-only pass-down acknowledgement, constrained activity append and supervisor-only guard telemetry updates are enabled through dedicated role-checked endpoints; visitor denial/edit, alert lifecycle, shift, sensor configuration, armory and other configuration writes remain owner-scoped.
- Database migration: existing `site_assignments` table is part of the earlier additive organisation migration; migration execution remains a separate deployment step.

## Planned site role policy

The least-privilege action matrix is defined in `src/db/site-access-policy.ts` and covered by `src/db/site-access-policy.test.ts`. The `view_site_workspace` action is enforced by the new assigned-site read route; the actions listed as enabled above are enforced by their dedicated routes; remaining actions are policy groundwork only.

| Action | Guard | Site supervisor |
|---|---:|---:|
| View assigned site workspace | Yes | Yes |
| Scan checkpoints | Yes | Yes |
| Create incident reports | Yes | Yes |
| Visitor check-in / check-out | Yes | Yes |
| Create shift pass-down | Yes | Yes |
| Acknowledge shift pass-down | No | Yes |
| Create shift pass-down | Yes | Yes |
| Append activity entries | Yes | Yes |
| Guard telemetry updates | No | Yes |
| Configure checkpoints | No | Yes |
| Resolve incidents | No | Yes |
| Manage sensors and alerts | No | Yes |
| Manage shifts and visitor records | No | Yes |
| Acknowledge pass-down records | No | Yes |
| Manage armory and Maps briefings | No | Yes |

Company-wide configuration, company memberships, client administration, currency settings, site ownership and destructive workspace restore are not granted by either site role. A server-side `resolveAssignedSiteContext` resolver validates the exact site primary key, active assignment, active company, active client (when assigned), and role/action permission, then returns the data owner's UID and site context. It is wired into the single assigned-site workspace read route. The role policy must be enforced server-side for every additional route and every record query before shared-site writes are enabled.
