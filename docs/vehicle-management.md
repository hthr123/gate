# Watchpost vehicle management

## Vehicle register

The vehicle register is site-scoped and stores the registration plate, make, model, colour, registered owner, organisation, authorised driver names, optional photograph URL, status, validity window and administrative notes. Registration numbers are normalised for matching (case-insensitive; spaces and hyphens ignored).

Vehicle registration and suspension are supervisor-only. Guards assigned to the site can search the register and record gate movements. Each movement is retained as a separate event with the authenticated actor, direction, driver, decision and timestamp.

## API

All routes require Firebase authentication and resolve the caller's active assignment against the immutable site primary key and company.

- `GET /api/ops/organisations/:companyId/sites/:sitePk/vehicles?search=` — search the site register (up to 500 records).
- `POST /api/ops/organisations/:companyId/sites/:sitePk/vehicles` — supervisor registers a vehicle using `{ "vehicle": { "plateNumber", "make", "model", "colour", "registeredOwner", "organisation?", "authorisedDrivers?", "photographUrl?", "validFrom?", "validUntil?", "notes?" } }`.
- `PATCH /api/ops/organisations/:companyId/sites/:sitePk/vehicles/:vehicleId/status` — supervisor activates, suspends or expires a record.
- `POST /api/ops/organisations/:companyId/sites/:sitePk/vehicle-movements` — gate guard records an entry/exit using `{ "movement": { "plateNumber", "direction", "driverName", "visitorName?", "hostPerson?", "purpose?", "notes?" } }`.
- `GET /api/ops/organisations/:companyId/sites/:sitePk/vehicle-movements` — latest 300 movement events.

The movement endpoint records unknown, suspended and out-of-validity vehicles as denied unless a matching active temporary authorisation exists. Exits are always recorded so vehicles can leave even when their registration is unknown or suspended. Temporary approvals are consumed atomically on entry, preventing two concurrent gate checks from using the same one-entry approval. A registered vehicle is not a substitute for verifying the driver or the purpose of the visit.

## Deliberate limitations of this first backend phase

- Photograph storage is represented by an optional HTTPS URL; a secure object-storage upload flow has not yet been implemented.
- Reception approval and time-limited temporary vehicle authorisations are not yet implemented. Unknown vehicles remain denied until a separately authorised workflow exists.
- Gate tablet user interface, plate OCR, camera integration, automatic number-plate recognition and offline movement synchronisation are not yet implemented.
- The migration is additive and has not been applied to any database.

- `GET /api/ops/vehicles/:siteId/temporary-authorisations` — list recent temporary approvals.
- `POST /api/ops/vehicles/:siteId/temporary-authorisations` — record a phone-confirmed temporary approval. The approval expires within 48 hours and defaults to one entry.
- `DELETE /api/ops/vehicles/:siteId/temporary-authorisations/:authorisationId` — revoke an unused active approval.
