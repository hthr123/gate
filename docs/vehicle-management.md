# Watchpost vehicle management

## Vehicle register

The vehicle register is scoped to an individual site and stores the registration plate, make, model, colour, registered owner, organisation, authorised driver names, optional photograph URL, status, validity window and administrative notes. Registration numbers are normalised for matching (case-insensitive; spaces and hyphens ignored).

Authenticated workspace owners can administer vehicles in their own sites. Assigned-site access uses the immutable site primary key and company context: guards can search the register and record gate movements; site supervisors can register, suspend and reactivate vehicles and record temporary approvals. Every gate movement is retained as a separate event with actor, direction, driver, decision and timestamp.

## Gate workflow

The tablet-oriented **Entrance Gatehouse** screen combines vehicle plate lookup and movement logging with visitor registration and check-out. The visitor form requires the name of the receptionist who confirmed the visit and records the confirmation timestamp on the visitor record. Visitor records display the receptionist name in the visitor log and CSV export.

- Search the number plate on arrival.
- If the vehicle is active and within its validity dates, record the driver and purpose.
- If it is unknown, suspended or expired, do not automatically admit it.
- Call reception. After reception confirms the visit, an authorised supervisor records the receptionist's name and the details of a temporary approval.
- A temporary approval is valid for no more than 48 hours and defaults to one entry. It is consumed atomically when the vehicle enters, so concurrent gate checks cannot both use a one-entry approval.
- Exits are always recorded, even for unknown or suspended vehicles, so the system does not prevent vehicles from leaving.
- A registered vehicle is not proof that every driver is authorised. The gate guard must confirm the driver's identity; where authorised drivers are listed, the name must match. Temporary approvals are tied to the approved driver name.

## API

### Owner workspace routes

These routes require Firebase authentication and constrain every operation to a site owned by the authenticated user.

- `GET /api/ops/vehicles/:siteId?search=` — search the site register.
- `POST /api/ops/vehicles/:siteId` — register a vehicle using `{ "vehicle": { "plateNumber", "make", "model", "colour", "registeredOwner", "organisation?", "authorisedDrivers?", "photographUrl?", "validFrom?", "validUntil?", "notes?" } }`.
- `PATCH /api/ops/vehicles/:siteId/:vehicleId/status` — activate, suspend or expire a record.
- `POST /api/ops/vehicles/:siteId/movements` and `GET /api/ops/vehicles/:siteId/movements` — record and list gate movements.
- `GET /api/ops/vehicles/:siteId/temporary-authorisations` — list recent temporary approvals.
- `POST /api/ops/vehicles/:siteId/temporary-authorisations` — record a phone-confirmed approval using `{ "authorisation": { "plateNumber", "driverName", "hostPerson", "purpose", "receptionContactName", "validUntil", "visitorName?", "entriesAllowed?" } }`.
- `DELETE /api/ops/vehicles/:siteId/temporary-authorisations/:authorisationId` — revoke an unused active approval.

### Assigned-site routes

All assigned-site routes require Firebase authentication and resolve the caller's active assignment against the immutable site primary key and company.

- `GET /api/ops/organisations/:companyId/sites/:sitePk/vehicles?search=` — search the site register.
- `POST /api/ops/organisations/:companyId/sites/:sitePk/vehicles` — supervisor registers a vehicle.
- `PATCH /api/ops/organisations/:companyId/sites/:sitePk/vehicles/:vehicleId/status` — supervisor changes status.
- `POST /api/ops/organisations/:companyId/sites/:sitePk/vehicle-movements` and `GET /api/ops/organisations/:companyId/sites/:sitePk/vehicle-movements` — gate movement records.
- `GET /api/ops/organisations/:companyId/sites/:sitePk/temporary-vehicle-authorisations` — list approvals.
- `POST /api/ops/organisations/:companyId/sites/:sitePk/temporary-vehicle-authorisations` and `DELETE /api/ops/organisations/:companyId/sites/:sitePk/temporary-vehicle-authorisations/:authorisationId` — supervisor records or revokes phone-confirmed approvals.

## Deliberate limitations

- Visitor check-in now stores the receptionist name and confirmation timestamp. A separate receptionist login and digital approval inbox are not yet implemented.
- The owner console supports camera capture or image selection when registering a vehicle. The browser resizes and re-encodes the image as JPEG. PostgreSQL stores up to 1 MiB in the registration transaction.
- Photo reads require a current Firebase token and exact site ownership or supervisor vehicle-management permission. Gatehouse lookup excludes image data. Photo responses are private and non-cacheable.
- Validate additive migration `0015_private_vehicle_photographs` and cross-site photo access on an isolated pilot database before rollout. Existing HTTPS URL records are retained.
- Temporary approval is currently recorded by an authenticated owner or site supervisor after a telephone confirmation. The receptionist's name, approving user, method, expiry and one-entry limit are retained. A separate receptionist login and digital approval inbox are not yet implemented.
- The public demo preview is read-only for vehicle operations because no operational database is connected.
- Plate OCR, automatic number-plate recognition and offline movement synchronisation are not yet implemented.
- The migrations are additive and have not been applied to any database.
