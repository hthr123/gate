import { Guard, ShiftAssignment } from '../types';

export interface PatrolRouteOption {
  id: string;
  name: string;
}

/**
 * Builds a plain-text roster + route message for a single site, suitable
 * for pasting (or wa.me-prefilling) into that site's WhatsApp group.
 *
 * Deliberately plain text, no markdown/emoji-heavy formatting: WhatsApp
 * renders *bold* and _italic_ markers, which this uses sparingly, but the
 * message must stay readable if copy-pasted into SMS or printed as well.
 */
export function buildRosterMessage(
  siteName: string,
  shifts: ShiftAssignment[],
  guards: Guard[],
  routes: PatrolRouteOption[],
  dateLabel: string = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
): string {
  const routeNameById = new Map(routes.map((r) => [r.id, r.name]));
  const guardById = new Map(guards.map((g) => [g.id, g]));

  const shiftGroups: ShiftAssignment['shiftName'][] = [
    'Morning',
    'Swing',
    'Night',
  ];

  const lines: string[] = [];
  lines.push(`*Watchpost Roster — ${siteName}*`);
  lines.push(dateLabel);
  lines.push('');

  for (const group of shiftGroups) {
    const rows = shifts.filter((s) => s.shiftName === group);
    if (rows.length === 0) continue;

    const window =
      group === 'Night'
        ? '22:00–06:00'
        : group === 'Morning'
        ? '06:00–14:00'
        : '14:00–22:00';

    lines.push(`*${group} (${window})*`);
    for (const row of rows) {
      const guard = guardById.get(row.guardId);
      const routeName = guard?.routeId
        ? routeNameById.get(guard.routeId) ?? 'Unassigned route'
        : 'No route assigned';
      lines.push(`• ${row.callsign} ${row.guardName} — ${row.post}`);
      lines.push(`   Route: ${routeName}`);
    }
    lines.push('');
  }

  lines.push(
    'Please confirm you have received your post and route for this shift.'
  );

  return lines.join('\n').trim();
}

/** Builds a wa.me link that opens WhatsApp with the message pre-filled,
 * ready for the sender to pick a contact/group and tap send. */
export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
