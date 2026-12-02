# Guard clock-in and clock-out

Apply migrations 0017 and 0018 to the isolated pilot database. The owner sets
roster dates and assigns the guard to the site. In **Shift command overview**,
the site supervisor links the dated shift to that guard's signed-in account.
Choose the account of the guard named on the roster entry.

On the phone, the signed-in guard opens **My roster**. Clock-in opens 15 minutes
before roster start and closes at roster end. Clock-out is available after
self clock-in, including after roster end. Attendance uses server time and
records the authenticated actor. Concurrent retries return the original receipt.
The existing supervisor no-show alert remains available for acknowledgement.

An active assignment to the exact site is required at submission time.
There is no local queue for attendance. A connected phone must receive a
server receipt before it can show the action as recorded. Verify the workflow
on a work phone with sample staff before inviting operational users.
