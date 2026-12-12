# Guard cards and checkpoint readers

In the assigned supervisor portal, open **Guard cards and checkpoint readers**, choose the guard or checkpoint, and issue the corresponding key. Compatible Android browsers can write the card directly over HTTPS.

Provision a card for an active guard assignment using the authenticated supervisor endpoint `POST /api/ops/organisations/:companyId/sites/:sitePk/guard-cards` with `{ "guardUid": "..." }`. Write the returned `cardKey` as the sole text record on a programmable NFC card. An assignment update invalidates its previously issued card. Issuing another card rotates the credential.

Provision the reader using the authenticated supervisor endpoint `POST /api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/reader`. Store the returned `readerKey` in the device configuration. Rotation replaces the previous key for that checkpoint. Neither key can be retrieved from the server after issuance.

A reader reads the card text and sends `POST /api/reader/taps` over HTTPS with the reader key in `X-Reader-Key` and JSON containing `cardKey` and a newly generated UUID `eventId`. Reuse the same event ID if the response is lost. Show success after the API returns `ok: true`. Never include credentials in device logs. For a buffered tap, include the original UTC time as `capturedAt` (the format emitted by `Date.toISOString()`). The server accepts times up to 24 hours old and rejects times more than one minute ahead, clamping smaller future offsets to receipt time. Omit the field to use server receipt time. The audit log identifies reader-reported times and includes receipt time. A delayed tap cannot overwrite a newer checkpoint verification.

Use a device that can read an NDEF text record. The card contains a bearer credential, so a copied record can be presented as the card. Test reader compatibility, provisioning, rotation, lost-card handling, and network recovery with sample data before using these endpoints operationally. Reader firmware, physical hardware validation and durable reader-side offline buffering are separate from this API. Migration `0016_guard_card_readers` adds the credential tables.
