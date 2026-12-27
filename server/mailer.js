// Sends the sign-in email: a 6-digit code (for the installed app) and a link (for the browser).
// Production: set RESEND_API_KEY and MAIL_FROM (an address on a domain verified in Resend).
// Local development only: set MAIL_DEV_LOG=1 to print the code and link to the server log instead.

export const mailReady = () => !!process.env.RESEND_API_KEY || process.env.MAIL_DEV_LOG === '1';

export async function sendLoginEmail(email, code, link, minutes) {
  const subject = `${code} is your Okay2Eat code`;
  const text = `Your Okay2Eat sign-in code is ${code}\n\nType it into the app. Or tap this link to sign in on this device:\n${link}\n\nIt works once and expires in ${minutes} minutes. If you didn't ask for it, ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1b1a17">
<p>Your <b>Okay2Eat</b> sign-in code:</p>
<p style="font-size:34px;font-weight:800;letter-spacing:8px;margin:8px 0 18px">${code}</p>
<p>Type it into the app. Or tap the button to sign in on this device.</p>
<p><a href="${link}" style="display:inline-block;background:#f2b705;color:#1b1a17;padding:12px 22px;border-radius:10px;font-weight:700;text-decoration:none">Sign in to Okay2Eat</a></p>
<p style="color:#66625a;font-size:14px">The code and link work once and expire in ${minutes} minutes. If you didn't ask for this, you can ignore this email.</p></div>`;

  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Okay2Eat <onboarding@resend.dev>', to: [email], subject, text, html }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  if (process.env.MAIL_DEV_LOG === '1') {
    console.log(`[dev mail] sign-in for ${email}: code ${code}, link ${link}`);
    return;
  }
  throw new Error('Email sending is not configured');
}
