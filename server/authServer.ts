import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';

const PORT = Number(process.env.AUTH_SERVER_PORT || 5179);
const APP_URL = (process.env.APP_URL || 'http://localhost:5178').replace(/\/$/, '');
const AUTH_SECRET =
  process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');

const SESSION_COOKIE = 'lumen_session';
const STATE_COOKIE = 'lumen_oauth_state';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

interface SessionUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  provider: 'google' | 'github';
  createdAt: number;
}

interface SignedPayload {
  user: SessionUser;
  exp: number;
}

function signToken(payload: SignedPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string | undefined): SessionUser | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;

  const expected = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8')
    ) as SignedPayload;
    if (Date.now() > parsed.exp) return null;
    return parsed.user;
  } catch {
    return null;
  }
}

function setSessionCookie(res: express.Response, user: SessionUser): void {
  const token = signToken({ user, exp: Date.now() + SESSION_TTL_MS });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: APP_URL.startsWith('https://'),
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split('.');
  if (parts.length < 2) return {};
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return {};
  }
}

function getConfiguredProviders() {
  return {
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    github: Boolean(process.env.GITHUB_ID && process.env.GITHUB_SECRET),
  };
}

const app = express();
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Report which OAuth 2.0 providers have server credentials configured
app.get('/api/auth/providers', (_req, res) => {
  res.json(getConfiguredProviders());
});

// Return current authenticated session user
app.get('/api/auth/session', (req, res) => {
  const user = verifyToken(req.cookies?.[SESSION_COOKIE]);
  res.json({ user });
});

// Clear session cookie
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// 1. GOOGLE OAUTH 2.0 (prompt=select_account)
// -----------------------------------------------------------------------------
app.get('/api/auth/google', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
    res.redirect(`${APP_URL}/?auth_error=google_not_configured`);
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(STATE_COOKIE, state, { httpOnly: true, sameSite: 'lax', maxAge: 600_000 });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${APP_URL}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    access_type: 'online',
    state,
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

app.get('/api/auth/google/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const state = String(req.query.state || '');
  const savedState = req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE);

  if (!code || !state || state !== savedState) {
    res.redirect(`${APP_URL}/?auth_error=invalid_state`);
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID || '',
        client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
        redirect_uri: `${APP_URL}/api/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });

    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) throw new Error('Missing Google access_token');

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = (await profileRes.json()) as {
      sub: string;
      email: string;
      name?: string;
      picture?: string;
    };

    setSessionCookie(res, {
      id: `google:${profile.sub}`,
      name: profile.name || profile.email.split('@')[0],
      email: profile.email,
      avatarUrl: profile.picture,
      provider: 'google',
      createdAt: Date.now(),
    });
    res.redirect(`${APP_URL}/`);
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.redirect(`${APP_URL}/?auth_error=google_callback_failed`);
  }
});

// -----------------------------------------------------------------------------
// 2. GITHUB OAUTH 2.0 (read:user, user:email)
// -----------------------------------------------------------------------------
app.get('/api/auth/github', (_req, res) => {
  const clientId = process.env.GITHUB_ID;
  if (!clientId || !process.env.GITHUB_SECRET) {
    res.redirect(`${APP_URL}/?auth_error=github_not_configured`);
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(STATE_COOKIE, state, { httpOnly: true, sameSite: 'lax', maxAge: 600_000 });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${APP_URL}/api/auth/github/callback`,
    scope: 'read:user user:email',
    state,
  });

  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

app.get('/api/auth/github/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const state = String(req.query.state || '');
  const savedState = req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE);

  if (!code || !state || state !== savedState) {
    res.redirect(`${APP_URL}/?auth_error=invalid_state`);
    return;
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_ID || '',
        client_secret: process.env.GITHUB_SECRET || '',
        code,
        redirect_uri: `${APP_URL}/api/auth/github/callback`,
      }),
    });

    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) throw new Error('Missing GitHub access_token');

    const ghHeaders = {
      Authorization: `Bearer ${tokens.access_token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'lumen-ocr-study-studio',
    };

    const userRes = await fetch('https://api.github.com/user', { headers: ghHeaders });
    const ghUser = (await userRes.json()) as {
      id: number;
      login: string;
      name?: string;
      email?: string;
      avatar_url?: string;
    };

    let email = ghUser.email;
    if (!email) {
      const emailsRes = await fetch('https://api.github.com/user/emails', {
        headers: ghHeaders,
      });
      const emails = (await emailsRes.json()) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      email =
        emails.find((e) => e.primary && e.verified)?.email ||
        emails.find((e) => e.verified)?.email ||
        `${ghUser.login}@users.noreply.github.com`;
    }

    setSessionCookie(res, {
      id: `github:${ghUser.id}`,
      name: ghUser.name || ghUser.login,
      email,
      avatarUrl: ghUser.avatar_url,
      provider: 'github',
      createdAt: Date.now(),
    });
    res.redirect(`${APP_URL}/`);
  } catch (err) {
    console.error('GitHub OAuth callback error:', err);
    res.redirect(`${APP_URL}/?auth_error=github_callback_failed`);
  }
});

app.listen(PORT, () => {
  console.log(`LUMEN OAuth 2.0 server listening on http://localhost:${PORT}`);
});
