# Watchpost API: organisation foundation

All routes below require a valid Firebase bearer token. The server derives the acting user from the verified token; clients must never send a trusted `userUid`.

- `GET /api/organisations`: list active organisations where the caller has an active company membership.
- `POST /api/organisations`: create an organisation and atomically make the caller its initial `company_owner`.
- `GET /api/organisations/:companyId/clients`: list active clients for a company only after membership verification.
- `POST /api/organisations/:companyId/clients`: create a client only for active company owners, system administrators or operations managers.

Organisation creation accepts `name`, optional `legalName`, optional `registrationNumber`, and optional three-letter `defaultCurrency` (defaults to USD). Client creation accepts `name`, optional `legalName`, `contactEmail`, and `contactPhone`.

## Deliberate Phase 1 boundary

Existing operational records continue to use their existing `owner_uid` ownership. The nullable `sites.company_id` and `sites.client_id` columns are not automatically populated. Do not treat company membership as permission to read every legacy operational record. Before exposing company-wide operations, add explicit site assignment and client/site scope checks to each operational route and migrate legacy records deliberately.

- `PUT /api/organisations/:companyId/clients/:clientId/sites/:siteId`: link a site owned by the authenticated caller to a client in the specified company. The caller must have an active administrative company role. A legacy unassigned site can be claimed by its current owner; a site already assigned to another company cannot be moved through this endpoint.

## Company currency configuration

- `GET /api/organisations/:companyId/currencies` lists enabled and disabled currencies for an active company member.
- `PUT /api/organisations/:companyId/currencies` replaces the enabled set and default currency. Only company_owner, system_admin and operations_manager memberships may update it.
- `POST /api/organisations` accepts `supportedCurrencies` alongside `defaultCurrency`; the default must be included in the supported set.
- `GET /api/organisations/:companyId/sites` lists sites linked to the company, including their current client assignment.


## Company team membership administration

These endpoints are restricted to active company administrators (company owner, system administrator or operations manager):

- `GET /api/organisations/:companyId/members` lists company membership metadata.
- `POST /api/organisations/:companyId/members` adds or reactivates an existing verified Watchpost account by email. It is not an email invitation.
- `DELETE /api/organisations/:companyId/members/:membershipId` revokes a membership without deleting its audit trail.
- `GET /api/organisations/:companyId/membership-events` returns the latest 200 membership lifecycle events.

Role assignment is hierarchical: owners may assign non-owner roles; system administrators may assign operations manager and lower roles; operations managers may assign area manager, HR officer and finance officer. Company-owner memberships cannot be assigned or revoked through these routes. Self-revocation and revoking the last active administrator are blocked. Membership does not itself grant site operational access.
