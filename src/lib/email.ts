import { Resend } from 'resend';

// Transactional email (operator invites, for now) is sent via Resend. If
// RESEND_API_KEY isn't set — e.g. in local dev — sending is skipped and the
// email is logged instead, so the rest of the invite flow still works and
// can be exercised without a real email provider configured.
const apiKey = process.env.RESEND_API_KEY;
const resend = apiKey ? new Resend(apiKey) : null;
const fromAddress = process.env.RESEND_FROM_EMAIL || 'Watchpost <onboarding@resend.dev>';

export async function sendInviteEmail(params: {
  to: string;
  inviterName: string;
  companyName: string;
  role: string;
  acceptUrl: string;
}) {
  const roleLabel = params.role.replaceAll('_', ' ');
  const subject = `${params.inviterName} invited you to Watchpost`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
      <h2 style="color: #1d4ed8;">You've been invited to Watchpost</h2>
      <p>${params.inviterName} has invited you to join <strong>${params.companyName}</strong> on Watchpost as a <strong>${roleLabel}</strong>.</p>
      <p>Click below to create your password and sign in:</p>
      <p>
        <a href="${params.acceptUrl}" style="display:inline-block;background:#2563eb;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
          Accept invitation
        </a>
      </p>
      <p style="color:#64748b;font-size:12px;">If you weren't expecting this invitation, you can safely ignore this email.</p>
    </div>
  `;

  if (!resend) {
    console.warn(
      `[email] RESEND_API_KEY not set; skipping send. Would have emailed ${params.to}: ${params.acceptUrl}`
    );
    return { sent: false as const };
  }

  const result = await resend.emails.send({
    from: fromAddress,
    to: params.to,
    subject,
    html,
  });
  if (result.error) {
    throw new Error(`Unable to send invite email: ${result.error.message}`);
  }
  return { sent: true as const };
}
