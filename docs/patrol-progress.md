# Individual patrol completion

Apply migration 0019 to the isolated pilot database. Link a dated roster shift
to a guard account and configure explicit checkpoints on the rostered guard's
route. In **Shift command overview**, an assigned site supervisor can see
which route checkpoints the linked account has verified during its active
shift and the most recent verification time for each.

Secure QR and phone NFC scans and authenticated card-reader taps count.
A different guard's scan, a scan before clock-in or roster start, and a scan
at another site do not count. Replayed phone scans use the accepted scan
time. Generic activity entries and scans recorded before the migration do
not count toward individual progress. The site-wide patrol deadline worker
continues to track coverage independently.
