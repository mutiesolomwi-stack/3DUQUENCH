import express from 'express';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const emailPayloadSchema = z.object({
  to: z.string().trim().email('Valid recipient email address required.'),
  recipientName: z.string().trim().max(120).optional(),
  subject: z.string().trim().min(2).max(180),
  body: z.string().trim().min(2).max(4000),
  category: z.enum(['payments', 'classes', 'attendance', 'general', 'security']).default('general'),
  actionLabel: z.string().trim().max(60).optional(),
  actionUrl: z.string().trim().url().optional(),
});

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildBrandedEmailHtml(params: {
  recipientName?: string;
  subject: string;
  body: string;
  actionLabel?: string;
  actionUrl?: string;
}): string {
  const safeName = params.recipientName ? escapeHtml(params.recipientName) : 'Eduquench Member';
  const safeSubject = escapeHtml(params.subject);
  const safeBody = escapeHtml(params.body).replace(/\n/g, '<br />');
  const safeActionLabel = params.actionLabel ? escapeHtml(params.actionLabel) : '';
  const safeActionUrl =
    params.actionUrl && /^https?:\/\//i.test(params.actionUrl)
      ? escapeHtml(params.actionUrl)
      : '';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#E8F6FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #d7e3f4;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0B3D91;padding:20px 24px;color:#ffffff;">
                <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">Eduquench</div>
                <div style="font-size:12px;opacity:0.85;margin-top:2px;">Verified attendance &amp; class access · Kenya</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px;font-size:14px;color:#475569;">Hello ${safeName},</p>
                <h1 style="margin:0 0 12px;font-size:19px;line-height:1.3;color:#0f172a;">${safeSubject}</h1>
                <p style="margin:0 0 20px;font-size:14.5px;line-height:1.6;color:#334155;">${safeBody}</p>
                ${
                  safeActionUrl && safeActionLabel
                    ? `<a href="${safeActionUrl}" style="display:inline-block;background:#0B3D91;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:999px;">${safeActionLabel}</a>`
                    : ''
                }
              </td>
            </tr>
            <tr>
              <td style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;">
                Sent by Eduquench in East Africa Time (Africa/Nairobi). Manage your preferences inside the Notifications centre.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/notifications/health', (_req, res) => {
    const configured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
    res.json({ ok: true, provider: 'resend', configured });
  });

  app.post('/api/notifications/email', async (req, res) => {
    const parsed = emailPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        status: 'failed',
        provider: 'resend',
        message: parsed.error.issues[0]?.message || 'Invalid email payload.',
      });
      return;
    }

    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.EMAIL_FROM;

    if (!apiKey || !fromEmail) {
      res.status(503).json({
        ok: false,
        status: 'not_configured',
        provider: 'resend',
        message:
          'Email provider credentials (RESEND_API_KEY and EMAIL_FROM) are not configured on the server yet. Email was not sent.',
      });
      return;
    }

    const html = buildBrandedEmailHtml(parsed.data);

    // Retry once on transient 5xx / network failure
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [parsed.data.to],
            subject: parsed.data.subject,
            html,
            text: parsed.data.body,
          }),
        });

        const payload = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
        if (response.ok) {
          res.json({
            ok: true,
            status: 'sent',
            provider: 'resend',
            providerMessageId: payload.id,
            message: 'Email accepted by Resend for delivery.',
          });
          return;
        }

        if (response.status < 500 || attempt === 2) {
          res.status(502).json({
            ok: false,
            status: 'failed',
            provider: 'resend',
            message: payload.message || `Resend returned status ${response.status}.`,
          });
          return;
        }
      } catch (err) {
        if (attempt === 2) {
          res.status(502).json({
            ok: false,
            status: 'failed',
            provider: 'resend',
            message: err instanceof Error ? err.message : 'Network error calling Resend.',
          });
          return;
        }
      }
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Eduquench server listening on http://localhost:${port}`);
  });
}

void createApp();
