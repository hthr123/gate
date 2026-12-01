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

**A site assignment is currently an administrative record, not an operational permission grant.** The API returns `operationalAccessEnabled: false` on assignment creation and listing. Existing operational workspace reads, bootstrap, and writes remain scoped to the authenticated site's owner UID. A user listed as assigned may retrieve only the assigned-site directory metadata from `/api/ops/assigned-sites`. They must not be treated as authorized to view or change that site's guards, incidents, patrols, visitor logs, armory records, or other operational data.

Shared operational access must remain disabled until the complete read/write route set is migrated to a site-owner-aware authorization model, with composite owner/site scoping, actor auditing, and tests for cross-company and cross-site isolation. Do not change this boundary by enabling access in the UI alone.

## Rollout status

- Assignment persistence and company-admin API authorization: implemented on the feature branch.
- Append-only assignment lifecycle events and administrator attribution: implemented; migration `0005_site_assignment_audit.sql` must be applied before using the new audit fields/endpoints.
- Operational activity rows now distinguish the data owner from the acting user through `activity_logs.actor_uid`; migration `0006_activity_actor_audit.sql` backfills legacy rows to their existing owner UID. Current operational writes remain owner-scoped.
- Assignment management UI: implemented in the Organisation screen for company administrators.
- Owner-aware assigned-site context resolver: implemented but not yet used by operational routes.
- Authenticated assigned-site directory endpoint: implemented; it returns site metadata only and explicitly reports `operationalAccessEnabled: false`.
- Shared operational access: not implemented.
- Database migration: existing `site_assignments` table is part of the earlier additive organisation migration; migration execution remains a separate deployment step.

## Planned site role policy

The least-privilege action matrix is defined in `src/db/site-access-policy.ts` and covered by `src/db/site-access-policy.test.ts`. It is a policy definition and regression-tested contract, not yet an authorization middleware for operational routes.

| Action | Guard | Site supervisor |
|---|---:|---:|
| View assigned site workspace | Yes | Yes |
| Scan checkpoints | Yes | Yes |
| Create incident reports | Yes | Yes |
| Visitor check-in / check-out | Yes | Yes |
| Create shift pass-down | Yes | Yes |
| Append activity entries | Yes | Yes |
| Guard telemetry updates | No | Yes |
| Configure checkpoints | No | Yes |
| Resolve incidents | No | Yes |
| Manage sensors and alerts | No | Yes |
| Manage shifts and visitor records | No | Yes |
| Acknowledge pass-down records | No | Yes |
| Manage armory and Maps briefings | No | Yes |

Company-wide configuration, company memberships, client administration, currency settings, site ownership and destructive workspace restore are not granted by either site role. A server-side `resolveAssignedSiteContext` resolver now validates the exact site primary key, active assignment, active company, active client (when assigned), and role/action permission, then returns the data owner's UID and site context. It is groundwork only and is not yet wired into operational routes. The role policy must be enforced server-side for every route and every record query before shared-site access is enabled.
