# Dated roster and no-show alerts

Apply migration 0017 before enabling this workflow. Existing shifts remain
available with their original labels. They only qualify for no-show detection
after an operator sets both roster dates.

In the owner workspace, open **Shifts**, select **Set roster dates** for a
scheduled shift, and enter its start and end in the device's local time.
The server stores UTC instants. The owner can mark arrival from the Shifts
view. A shift still scheduled 15 minutes after its start, and still in progress
by its roster window, produces one in-app alert per occurrence. The alert is
retained for the supervisor to acknowledge. The recorded status reflects
operator attendance entry. Guard self clock-in and offline attendance are
separate workflows.

Set `WATCHPOST_ROSTER_ALERTS=true` on the authenticated server to run the
30-second database check. The worker is disabled in demo mode. Test with
sample shifts and verify site isolation before enabling it for a pilot.
