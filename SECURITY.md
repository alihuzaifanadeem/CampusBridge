# CampusBridge authentication and deployment

## Authentication

- Local email/password login issues standard HS256 JWT access tokens using PyJWT. The API pins the algorithm and validates signature, issuer, audience, type, subject, session, issued-at and expiry. Access tokens last 15 minutes and live only in JavaScript memory.
- A separate 256-bit-plus opaque refresh token is kept in an HttpOnly, SameSite=Lax cookie restricted to `/api/auth`. Only its SHA-256 hash is stored in PostgreSQL. Refresh rotates the token atomically; reuse revokes the entire session, including its JWTs. Refresh sessions have an absolute 30-day expiry (one day without Remember me).
- Every protected API request checks the database session and current user status. Logout revokes the session immediately and clears the cookies. Other open browser tabs receive a sign-out signal. Signing keys should be rotated if compromised; doing so invalidates all access tokens.
- Refresh and cookie-based logout require an exact trusted Origin plus a session-bound double-submit CSRF token. Local development uses HTTP cookies only on localhost; production requires HTTPS and Secure cookies. CORS allows only `PUBLIC_ORIGIN`.
- New passwords use Argon2id. Existing PBKDF2 hashes are upgraded on successful login. Sign-in attempts are limited in PostgreSQL per email and source address. Configure trusted proxy handling carefully if changing the proxy topology; never blindly trust client-supplied forwarded headers.
- Demo UI login and network-error fallback have been removed. Demo seeding is disabled by default and forbidden in production. Account approval, role checks, and record ownership checks still apply.

## OAuth / OpenID Connect

Google and single-tenant Microsoft Entra use Authlib's Authorization Code flow with PKCE S256, state and OIDC nonce/ID-token validation. Provider tokens stay server-side and are not saved. No access token is put in a redirect URL.

Register an application with the desired provider. Store its client ID and secret in the ignored `.env` (or supply them from your deployment's secret manager). Do not send secrets in chat or commit them. Set:

- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- Microsoft: `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, and the specific university's UUID `MICROSOFT_TENANT_ID`. Multi-tenant `common`/`organizations` issuers are deliberately not accepted.
- Register the exact callback: `https://YOUR-HOST/api/auth/oauth/google/callback` or `https://YOUR-HOST/api/auth/oauth/microsoft/callback`. For local development, register `http://localhost:5173/api/auth/oauth/PROVIDER/callback` where the provider permits localhost.

Restart the API after setting provider credentials. Users first sign in with their approved local account, then choose **Settings → University sign-in → Link Google/Microsoft**. Subsequent provider sign-ins use the linked immutable provider subject. An email claim alone never links or creates an account, changes its role, or bypasses university approval. Unconfigured providers are hidden. Real provider login cannot be tested until an application is registered and its credentials supplied.

## Secrets and database

Run `python scripts/configure_security.py` for a new installation. Existing CampusBridge installations must use `python scripts/configure_security.py --rotate-existing` while the old database is running; this changes PostgreSQL's actual password, not just the environment variable. Secrets are independently generated and saved in ignored `.env`. Keep this file private and backed up securely. Never run `docker compose config` into shared logs because resolved output includes secrets.

The API uses the non-superuser `campusbridge_app` role with table CRUD and sequence access. A separate, one-shot migration service uses the database owner to create/alter schema and grant permissions. The API has no database owner credentials. Startup fails when signing secrets or database configuration are absent. Tables/data and media remain in named volumes. Docker installs the tested backend versions from `requirements.lock` and frontend versions from `package-lock.json`; update and retest these locks when patching dependencies.

`python scripts/rotate_demo_credentials.py` replaces accounts still using the historical public demo password, revokes their sessions, and saves new passwords to ignored `.local/account-credentials.json`. Accounts with custom passwords are not changed. Treat that file as a private password handover, not as an application configuration file. Local pgAdmin's saved password must be updated using `POSTGRES_PASSWORD` from `.env`.

## Local Docker

```
docker compose up -d --build
```

The built frontend is served by Caddy at `http://localhost:5173`. API and PostgreSQL ports are restricted to localhost. Local HTTP is intentionally separate from the production configuration.

## Public deployment

1. Provision a host and point a real DNS name to it. Configure private secrets and backup the existing database/media before moving them.
2. Set `PUBLIC_HOST` to the hostname and `PUBLIC_ORIGIN` to its exact `https://` origin (no trailing path). Configure OAuth credentials/callbacks if using university SSO.
3. Run `docker compose -f docker-compose.production.yml up -d --build`. Caddy obtains TLS certificates using ports 80/443; no database or API host ports are published. The internal API trusts Caddy's sanitized forwarded headers for rate limiting; do not publish its port or attach untrusted containers to this network. Use the same Compose project name when reusing existing volumes. Do not run `down -v` on a database you need.
4. Replace any historical demo passwords and configure your initial admin through a controlled database administration procedure. Do not enable demo seeding on production.

The frontend has CSP, anti-framing, MIME-sniffing and referrer headers; production Caddy sets HSTS. This is a hardened deployment baseline, not a penetration-test certification. Hosting, DNS, provider configuration, backup encryption, monitoring and operational secret rotation remain deployment responsibilities.

## Verification

After `docker compose up`, from PowerShell:

```
Get-Content backend/tests/test_auth_security.py -Raw | docker compose exec -T api python -
```

Tests use PostgreSQL transactions rolled back afterward. They cover signed JWT claims, invalid tokens, refresh rotation/replay, logout revocation, CSRF/origin checks, rate limiting, role restrictions, password migration and production cookie flags. Banner and yearly-participation regression tests can be run the same way.
