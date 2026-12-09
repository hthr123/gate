import { Guard, ShiftAssignment } from '../types';

export interface PatrolRouteOption {
  id: string;
  name: string;
}

/** Right-pads (or truncates) a string to a fixed width, for monospace alignment. */
function padCol(value: string, width: number): string {
  if (value.length >= width) return value.slice(0, width);
  return value + ' '.repeat(width - value.length);
}

/**
 * Builds a roster + route message for a single site, suitable for
 * pasting (or wa.me-prefilling) into that site's WhatsApp group.
 *
 * WhatsApp has no real table rendering, so each shift group's roster is
 * rendered as a fixed-width, monospaced block (wrapped in triple
 * backticks) — WhatsApp renders that in a monospace font, so the
 * columns line up like a table on any phone. Headings outside the
 * block still use *bold* markers, which WhatsApp renders normally.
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

  // Build every row up front so column widths line up across all groups.
  type Row = { call: string; guard: string; post: string; route: string };
  const rowsByGroup = new Map<ShiftAssignment['shiftName'], Row[]>();
  for (const group of shiftGroups) {
    const groupRows = shifts
      .filter((s) => s.shiftName === group)
      .map((row): Row => {
        const guard = guardById.get(row.guardId);
        const routeName = guard?.routeId
          ? routeNameById.get(guard.routeId) ?? 'Unassigned route'
          : 'No route assigned';
        return {
          call: row.callsign,
          guard: row.guardName,
          post: row.post,
          route: routeName,
        };
      });
    if (groupRows.length > 0) rowsByGroup.set(group, groupRows);
  }

  const allRows = Array.from(rowsByGroup.values()).flat();
  const callW = Math.min(
    8,
    Math.max(4, ...allRows.map((r) => r.call.length))
  );
  const guardW = Math.min(
    18,
    Math.max(5, ...allRows.map((r) => r.guard.length))
  );
  const postW = Math.min(
    22,
    Math.max(4, ...allRows.map((r) => r.post.length))
  );

  const lines: string[] = [];
  lines.push(`*Watchpost Roster — ${siteName}*`);
  lines.push(dateLabel);
  lines.push('');

  for (const group of shiftGroups) {
    const rows = rowsByGroup.get(group);
    if (!rows) continue;

    const window =
      group === 'Night'
        ? '22:00–06:00'
        : group === 'Morning'
        ? '06:00–14:00'
        : '14:00–22:00';

    lines.push(`*${group} (${window})*`);
    lines.push('```');
    lines.push(
      `${padCol('Call', callW)} ${padCol('Guard', guardW)} ${padCol(
        'Post',
        postW
      )} Route`
    );
    for (const row of rows) {
      lines.push(
        `${padCol(row.call, callW)} ${padCol(row.guard, guardW)} ${padCol(
          row.post,
          postW
        )} ${row.route}`
      );
    }
    lines.push('```');
    lines.push('');
  }

  lines.push(
    'Please confirm you have received your post and route for this shift.'
  );

  return lines.join('\n').trim();
}

/** Builds a WhatsApp share link that opens with the message pre-filled,
 * ready for the sender to pick a contact/group and tap send.
 *
 * Deliberately uses web.whatsapp.com/send rather than wa.me: wa.me's
 * click-to-chat format requires a phone number to pre-fill text — with
 * no number (sharing to an arbitrary contact/group, chosen at send
 * time) it silently drops the text and opens a blank chat list on
 * desktop. web.whatsapp.com/send?text=... is the actual WhatsApp Web
 * "share to any contact" endpoint (what api.whatsapp.com's "Continue
 * to WhatsApp Web" button links to) — linking to it directly skips
 * that generic app-vs-web landing page and, when already signed in to
 * WhatsApp Web in that browser, opens straight to the contact/group
 * picker with the text attached. */
export function buildWhatsAppShareUrl(message: string): string {
  return `https://web.whatsapp.com/send?text=${encodeURIComponent(message)}`;
}
