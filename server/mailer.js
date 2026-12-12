// Sends the magic-link email.
// Production: set RESEND_API_KEY and MAIL_FROM (an address on a domain verified in Resend).
// Local development only: set MAIL_DEV_LOG=1 to print the link to the server log instead.

export const mailReady = () => !!process.env.RESEND_API_KEY || process.env.MAIL_DEV_LOG === '1';

export async function sendLoginLink(email, link) {
  const subject = 'Your Okay2Eat sign-in link';
  const text = `Tap this link to sign in to Okay2Eat:\n\n${link}\n\nIt works once and expires in 15 minutes. If you didn't ask for it, ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1b1a17">
<p>Tap the button to sign in to <b>Okay2Eat</b>.</p>
<p><a href="${link}" style="display:inline-block;background:#f2b705;color:#1b1a17;padding:12px 22px;border-radius:10px;font-weight:700;text-decoration:none">Sign in to Okay2Eat</a></p>
<p style="color:#66625a;font-size:14px">The link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.</p></div>`;

  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Okay2Eat <onboarding@resend.dev>', to: [email], subject, text, html }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  if (process.env.MAIL_DEV_LOG === '1') {
    console.log(`[dev mail] sign-in link for ${email}: ${link}`);
    return;
  }
  throw new Error('Email sending is not configured');
}
