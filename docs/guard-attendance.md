# Guard clock-in and clock-out

Apply migrations 0017 and 0018 to the isolated pilot database. The owner sets
roster dates and assigns the guard to the site. In **Shift command overview**,
the site supervisor links the dated shift to that guard's signed-in account.
Choose the account of the guard named on the roster entry.

On the phone, the signed-in guard opens **My roster**. Clock-in opens 15 minutes
before roster start and closes at roster end. Clock-out is available after
self clock-in, including after roster end. Attendance records the authenticated actor. The phone submits its captured time,
and the audit entry identifies it as phone-reported and includes server receipt time. Concurrent retries return the original receipt.
The existing supervisor no-show alert remains available for acknowledgement.

An active assignment to the exact site is required at submission time.
Load My roster while connected before starting an offline shift. The portal
queues clock-in and clock-out on the device and uploads them in order after
reconnection, scoped to the same account and site. The server accepts phone
reported times up to 24 hours old, subject to the roster window. Times more
than one minute ahead are rejected, and smaller future offsets are clamped to
server time. Review any rejected item with the supervisor before dismissing it.
An offline clock-in can still produce a no-show alert before it syncs.
Verify offline capture and replay on a work phone with sample staff.
