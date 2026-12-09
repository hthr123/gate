import { DAYS_OF_WEEK, DayOfWeek, Guard, ShiftAssignment, WeeklyRosterEntry } from '../types';

export interface PatrolRouteOption {
  id: string;
  name: string;
}

const SHIFT_GROUPS: ShiftAssignment['shiftName'][] = ['Morning', 'Swing', 'Night'];

function shiftWindowLabel(group: ShiftAssignment['shiftName']): string {
  return group === 'Night'
    ? '22:00–06:00'
    : group === 'Morning'
    ? '06:00–14:00'
    : '14:00–22:00';
}

export type RosterRow = {
  call: string;
  guard: string;
  post: string;
  route: string;
};

/** Groups shifts by Morning/Swing/Night and resolves each guard's route
 * name, so both the text message and the image share the same rows. */
function buildRosterRows(
  shifts: ShiftAssignment[],
  guards: Guard[],
  routes: PatrolRouteOption[]
): Map<ShiftAssignment['shiftName'], RosterRow[]> {
  const routeNameById = new Map(routes.map((r) => [r.id, r.name]));
  const guardById = new Map(guards.map((g) => [g.id, g]));

  const rowsByGroup = new Map<ShiftAssignment['shiftName'], RosterRow[]>();
  for (const group of SHIFT_GROUPS) {
    const groupRows = shifts
      .filter((s) => s.shiftName === group)
      .map((row): RosterRow => {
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
  return rowsByGroup;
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
  const rowsByGroup = buildRosterRows(shifts, guards, routes);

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

  for (const group of SHIFT_GROUPS) {
    const rows = rowsByGroup.get(group);
    if (!rows) continue;

    const window = shiftWindowLabel(group);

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

/** Truncates text with an ellipsis so it fits within maxWidth px at the
 * canvas context's current font, rather than cutting at a fixed
 * character count. */
function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (
    truncated.length > 1 &&
    ctx.measureText(truncated + '…').width > maxWidth
  ) {
    truncated = truncated.slice(0, -1);
  }
  return truncated + '…';
}

/**
 * Renders the same roster data as a PNG image (a styled table card)
 * instead of text — for sites/readers where a picture is easier to
 * read than a monospaced WhatsApp message. WhatsApp links can't
 * pre-attach a file (no API lets a web page push media into another
 * site's share dialog), so this is downloaded to disk; the sender
 * still has to attach it in WhatsApp themselves.
 */
export function renderRosterImage(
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
): HTMLCanvasElement {
  const rowsByGroup = buildRosterRows(shifts, guards, routes);
  const groups = SHIFT_GROUPS.filter((g) => rowsByGroup.has(g));

  const width = 880;
  const paddingX = 28;
  const headerHeight = 92;
  const groupBandHeight = 34;
  const colHeaderHeight = 26;
  const rowHeight = 32;
  const groupGap = 16;
  const footerHeight = 44;

  const totalRows = groups.reduce(
    (sum, g) => sum + (rowsByGroup.get(g)?.length ?? 0),
    0
  );
  const height =
    headerHeight +
    groups.length * (groupBandHeight + colHeaderHeight + groupGap) +
    totalRows * rowHeight +
    footerHeight +
    16;

  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(dpr, dpr);

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, headerHeight);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText(`Watchpost Roster — ${siteName}`, paddingX, 44);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText(dateLabel, paddingX, 70);

  // Column x-positions
  const colCallX = paddingX;
  const colGuardX = paddingX + 76;
  const colPostX = paddingX + 280;
  const colRouteX = paddingX + 560;
  const colRouteMaxWidth = width - paddingX - colRouteX;
  const colGuardMaxWidth = colPostX - colGuardX - 12;
  const colPostMaxWidth = colRouteX - colPostX - 12;

  let y = headerHeight + 12;

  for (const group of groups) {
    const rows = rowsByGroup.get(group) ?? [];

    // Group band
    ctx.fillStyle = '#059669';
    ctx.fillRect(0, y, width, groupBandHeight);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(`${group}  ·  ${shiftWindowLabel(group)}`, paddingX, y + 23);
    y += groupBandHeight;

    // Column header row
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, y, width, colHeaderHeight);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('CALL', colCallX, y + 17);
    ctx.fillText('GUARD', colGuardX, y + 17);
    ctx.fillText('POST', colPostX, y + 17);
    ctx.fillText('ROUTE', colRouteX, y + 17);
    y += colHeaderHeight;

    rows.forEach((row, i) => {
      if (i % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, y, width, rowHeight);
      }
      const textY = y + 21;
      ctx.font = '13px Arial, sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(row.call, colCallX, textY);

      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.fillText(
        truncateToWidth(ctx, row.guard, colGuardMaxWidth),
        colGuardX,
        textY
      );

      ctx.font = '13px Arial, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.fillText(
        truncateToWidth(ctx, row.post, colPostMaxWidth),
        colPostX,
        textY
      );

      ctx.fillStyle = '#64748b';
      ctx.fillText(
        truncateToWidth(ctx, row.route, colRouteMaxWidth),
        colRouteX,
        textY
      );

      y += rowHeight;
    });

    y += groupGap;
  }

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText(
    'Please confirm you have received your post and route for this shift.',
    paddingX,
    y + 20
  );

  return canvas;
}

/** Triggers a browser download of a canvas as a PNG file. */
export function downloadCanvasAsPng(
  canvas: HTMLCanvasElement,
  filename: string
): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/** Converts a canvas to a PNG File, for the Web Share API (which only
 * accepts File/Blob, not a data URL). */
function canvasToPngFile(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not render roster image.'));
        return;
      }
      resolve(new File([blob], filename, { type: 'image/png' }));
    }, 'image/png');
  });
}

/**
 * Shares a roster image using the browser/OS native Share sheet (same
 * one a phone uses for "Share to..." — on mobile this lists WhatsApp
 * directly, turning it into a single tap). Falls back to a plain
 * download when the Web Share API or file-sharing isn't supported
 * (common on desktop browsers), since there's no other way to push a
 * file into WhatsApp from a web page.
 *
 * Returns which path was taken, so the UI can tell the user what
 * happened (e.g. "saved to Downloads" vs. nothing further needed).
 */
export async function shareOrDownloadRosterImage(
  canvas: HTMLCanvasElement,
  filename: string,
  shareText: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = await canvasToPngFile(canvas, filename);

  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: {
      files: File[];
      title?: string;
      text?: string;
    }) => Promise<void>;
  };

  if (nav.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: 'Watchpost Roster', text: shareText });
      return 'shared';
    } catch (error) {
      // AbortError means the user backed out of the share sheet themselves —
      // that's not a failure, just don't also force a download on them.
      if (error instanceof Error && error.name === 'AbortError') {
        return 'cancelled';
      }
      // Any other failure (e.g. share sheet errored): fall through to download.
    }
  }

  downloadCanvasAsPng(canvas, filename);
  return 'downloaded';
}

// ---------------------------------------------------------------------------
// Weekly roster (forward-looking Mon-Sun schedule, distinct from the
// live "who's on shift right now" view above)
// ---------------------------------------------------------------------------

/** Groups weekly-roster entries by day of week, then by Morning/Swing/
 * Night, resolving each guard's route the same way the daily roster
 * does, so the text message and image share identical rows. */
function buildWeeklyRosterRows(
  entries: WeeklyRosterEntry[],
  guards: Guard[],
  routes: PatrolRouteOption[]
): Map<DayOfWeek, Map<WeeklyRosterEntry['shiftName'], RosterRow[]>> {
  const routeNameById = new Map(routes.map((r) => [r.id, r.name]));
  // guards reserved for callers that may extend this with guard-level
  // lookups later; route resolution below uses the entry's own
  // routeId (the route planned for that specific day), not the
  // guard's live/current route.
  void guards;

  const byDay = new Map<DayOfWeek, Map<WeeklyRosterEntry['shiftName'], RosterRow[]>>();
  for (const day of DAYS_OF_WEEK) {
    const dayEntries = entries.filter((e) => e.dayOfWeek === day);
    if (dayEntries.length === 0) continue;

    const byShift = new Map<WeeklyRosterEntry['shiftName'], RosterRow[]>();
    for (const group of SHIFT_GROUPS) {
      const groupRows = dayEntries
        .filter((e) => e.shiftName === group)
        .map((entry): RosterRow => {
          const routeName = entry.routeId
            ? routeNameById.get(entry.routeId) ?? 'Unassigned route'
            : 'No route assigned';
          return {
            call: entry.callsign,
            guard: entry.guardName,
            post: entry.post,
            route: routeName,
          };
        });
      if (groupRows.length > 0) byShift.set(group, groupRows);
    }
    if (byShift.size > 0) byDay.set(day, byShift);
  }
  return byDay;
}

const DAY_FULL_NAME: Record<DayOfWeek, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

/**
 * Builds the Mon-Sun weekly roster as WhatsApp text: one *Day* heading
 * per day, with the same monospaced per-shift tables used by the daily
 * roster message, so guards can scroll through the whole week in a
 * single pre-filled message.
 */
export function buildWeeklyRosterMessage(
  siteName: string,
  entries: WeeklyRosterEntry[],
  guards: Guard[],
  routes: PatrolRouteOption[]
): string {
  const byDay = buildWeeklyRosterRows(entries, guards, routes);

  const allRows = Array.from(byDay.values())
    .flatMap((byShift) => Array.from(byShift.values()))
    .flat();
  const callW = Math.min(8, Math.max(4, ...allRows.map((r) => r.call.length)));
  const guardW = Math.min(18, Math.max(5, ...allRows.map((r) => r.guard.length)));
  const postW = Math.min(22, Math.max(4, ...allRows.map((r) => r.post.length)));

  const lines: string[] = [];
  lines.push(`*Watchpost Weekly Roster — ${siteName}*`);
  lines.push('');

  for (const day of DAYS_OF_WEEK) {
    const byShift = byDay.get(day);
    if (!byShift) continue;

    lines.push(`*${DAY_FULL_NAME[day]}*`);
    for (const group of SHIFT_GROUPS) {
      const rows = byShift.get(group);
      if (!rows) continue;

      lines.push(`${group} (${shiftWindowLabel(group)})`);
      lines.push('```');
      lines.push(
        `${padCol('Call', callW)} ${padCol('Guard', guardW)} ${padCol('Post', postW)} Route`
      );
      for (const row of rows) {
        lines.push(
          `${padCol(row.call, callW)} ${padCol(row.guard, guardW)} ${padCol(row.post, postW)} ${row.route}`
        );
      }
      lines.push('```');
    }
    lines.push('');
  }

  lines.push(
    'Please confirm you have received your post and route for each day of this week.'
  );

  return lines.join('\n').trim();
}

/**
 * Renders the Mon-Sun weekly roster as a single tall PNG image — one
 * section per day, each with its own shift sub-tables, same visual
 * style as the daily roster image.
 */
export function renderWeeklyRosterImage(
  siteName: string,
  entries: WeeklyRosterEntry[],
  guards: Guard[],
  routes: PatrolRouteOption[]
): HTMLCanvasElement {
  const byDay = buildWeeklyRosterRows(entries, guards, routes);
  const days = DAYS_OF_WEEK.filter((d) => byDay.has(d));

  const width = 880;
  const paddingX = 28;
  const headerHeight = 70;
  const dayBandHeight = 36;
  const groupLabelHeight = 24;
  const colHeaderHeight = 26;
  const rowHeight = 32;
  const groupGap = 8;
  const dayGap = 14;
  const footerHeight = 44;

  let bodyHeight = 0;
  for (const day of days) {
    bodyHeight += dayBandHeight;
    const byShift = byDay.get(day)!;
    for (const group of SHIFT_GROUPS) {
      const rows = byShift.get(group);
      if (!rows) continue;
      bodyHeight += groupLabelHeight + colHeaderHeight + rows.length * rowHeight + groupGap;
    }
    bodyHeight += dayGap;
  }

  const height = headerHeight + bodyHeight + footerHeight + 16;

  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, headerHeight);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText(`Watchpost Weekly Roster — ${siteName}`, paddingX, 44);

  const colCallX = paddingX;
  const colGuardX = paddingX + 76;
  const colPostX = paddingX + 280;
  const colRouteX = paddingX + 560;
  const colRouteMaxWidth = width - paddingX - colRouteX;
  const colGuardMaxWidth = colPostX - colGuardX - 12;
  const colPostMaxWidth = colRouteX - colPostX - 12;

  let y = headerHeight + 8;

  for (const day of days) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, y, width, dayBandHeight);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillText(DAY_FULL_NAME[day], paddingX, y + 24);
    y += dayBandHeight;

    const byShift = byDay.get(day)!;
    for (const group of SHIFT_GROUPS) {
      const rows = byShift.get(group);
      if (!rows) continue;

      ctx.fillStyle = '#059669';
      ctx.fillRect(0, y, width, groupLabelHeight);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px Arial, sans-serif';
      ctx.fillText(`${group}  ·  ${shiftWindowLabel(group)}`, paddingX, y + 17);
      y += groupLabelHeight;

      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, y, width, colHeaderHeight);
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px Arial, sans-serif';
      ctx.fillText('CALL', colCallX, y + 17);
      ctx.fillText('GUARD', colGuardX, y + 17);
      ctx.fillText('POST', colPostX, y + 17);
      ctx.fillText('ROUTE', colRouteX, y + 17);
      y += colHeaderHeight;

      rows.forEach((row, i) => {
        if (i % 2 === 1) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(0, y, width, rowHeight);
        }
        const textY = y + 21;
        ctx.font = '13px Arial, sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(row.call, colCallX, textY);

        ctx.font = 'bold 13px Arial, sans-serif';
        ctx.fillText(truncateToWidth(ctx, row.guard, colGuardMaxWidth), colGuardX, textY);

        ctx.font = '13px Arial, sans-serif';
        ctx.fillStyle = '#334155';
        ctx.fillText(truncateToWidth(ctx, row.post, colPostMaxWidth), colPostX, textY);

        ctx.fillStyle = '#64748b';
        ctx.fillText(truncateToWidth(ctx, row.route, colRouteMaxWidth), colRouteX, textY);

        y += rowHeight;
      });

      y += groupGap;
    }
    y += dayGap;
  }

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText(
    'Please confirm you have received your post and route for each day of this week.',
    paddingX,
    y + 20
  );

  return canvas;
}
