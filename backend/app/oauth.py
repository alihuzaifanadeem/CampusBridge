"""OAuth/OIDC Authorization Code + PKCE. Accounts must be linked while signed in."""
import os
import uuid

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import User, get_db
from .database.models import OAuthIdentity, AuthSession, RefreshToken
from .security import PUBLIC_ORIGIN, REFRESH_COOKIE, check_origin, check_csrf, current_user, digest, now, start_session

oauth = OAuth()
providers = []
for provider in ('google', 'microsoft'):
    prefix = provider.upper()
    client_id, secret = os.getenv(f'{prefix}_CLIENT_ID'), os.getenv(f'{prefix}_CLIENT_SECRET')
    if not client_id and not secret:
        continue
    if not client_id or not secret:
        raise RuntimeError(f'Both {prefix} client settings are required.')
    if provider == 'google':
        metadata = 'https://accounts.google.com/.well-known/openid-configuration'
    else:
        tenant = str(uuid.UUID(os.environ['MICROSOFT_TENANT_ID']))
        metadata = f'https://login.microsoftonline.com/{tenant}/v2.0/.well-known/openid-configuration'
    oauth.register(provider, client_id=client_id, client_secret=secret, server_metadata_url=metadata,
                   client_kwargs={'scope': 'openid email profile', 'code_challenge_method': 'S256'})
    providers.append(provider)


def client_for(provider):
    if provider not in providers:
        raise HTTPException(404, 'This sign-in provider is not configured.')
    return oauth.create_client(provider)


def install_oauth(app):
    @app.get('/api/auth/providers')
    def available_providers():
        return {'providers': providers}

    @app.get('/api/auth/oauth/{provider}/login')
    async def oauth_login(provider: str, request: Request):
        client = client_for(provider)
        request.session.clear()
        return await client.authorize_redirect(request, f'{PUBLIC_ORIGIN}/api/auth/oauth/{provider}/callback')

    @app.post('/api/auth/oauth/{provider}/link')
    async def oauth_link(provider: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
        check_origin(request)
        client = client_for(provider)
        token = db.get(RefreshToken, digest(request.cookies.get(REFRESH_COOKIE, '')))
        session = db.get(AuthSession, token.session_id) if token else None
        if not session or session.revoked or session.expires_at <= now() or session.user_id != user.id:
            raise HTTPException(401, 'Sign in again before linking an account.')
        check_csrf(request, session)
        request.session.clear()
        request.session['link_sid'] = session.id
        redirect = await client.authorize_redirect(request, f'{PUBLIC_ORIGIN}/api/auth/oauth/{provider}/callback', prompt='select_account')
        return JSONResponse({'url': redirect.headers['location']}, headers={'Cache-Control': 'no-store'})

    @app.get('/api/auth/oauth/{provider}/callback')
    async def oauth_callback(provider: str, request: Request, db: Session = Depends(get_db)):
        client = client_for(provider)
        link_sid = request.session.pop('link_sid', None)
        try:
            token = await client.authorize_access_token(request)
            claims = token.get('userinfo')
            if not claims or not claims.get('sub'):
                raise ValueError('Missing validated OIDC subject')
            identity = db.scalar(select(OAuthIdentity).where(OAuthIdentity.provider == provider, OAuthIdentity.subject == claims['sub']))
            if link_sid:
                session = db.get(AuthSession, link_sid)
                owner = db.get(User, session.user_id) if session else None
                refresh = db.get(RefreshToken, digest(request.cookies.get(REFRESH_COOKIE, '')))
                if not session or session.revoked or session.expires_at <= now() or not owner or not owner.active or not refresh or refresh.session_id != session.id:
                    raise ValueError('Linking session expired')
                if identity and identity.user_id != owner.id:
                    raise ValueError('Identity already linked')
                if not identity:
                    db.add(OAuthIdentity(provider=provider, subject=claims['sub'], user_id=owner.id))
                    db.commit()
                return RedirectResponse(f'{PUBLIC_ORIGIN}/settings?oauth=linked', status_code=303)
            owner = db.get(User, identity.user_id) if identity else None
            if not owner or not owner.active:
                return RedirectResponse(f'{PUBLIC_ORIGIN}/login?oauth_error=link_required', status_code=303)
            response = RedirectResponse(f'{PUBLIC_ORIGIN}/', status_code=303)
            # JWT stays out of the URL; the SPA obtains it using the refresh cookie.
            start_session(db, owner, response)
            return response
        except (OAuthError, ValueError, IntegrityError):
            db.rollback()
            return RedirectResponse(f'{PUBLIC_ORIGIN}/login?oauth_error=failed', status_code=303)
        finally:
            request.session.clear()
