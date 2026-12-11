import base64
import hashlib
import hmac
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import jwt
from fastapi import Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .database import User, get_db
from .database.models import AuthSession, RefreshToken, AuthRateLimit


def required_secret(name):
    value = os.environ.get(name, '')
    if len(value) < 43 or any(word in value.lower() for word in ('replace-with', 'change-before', 'development-key')):
        raise RuntimeError(f'{name} must be an independently generated secret of at least 43 characters.')
    return value


JWT_SECRET = required_secret('JWT_SECRET')
OAUTH_SESSION_SECRET = required_secret('OAUTH_SESSION_SECRET')
if JWT_SECRET == OAUTH_SESSION_SECRET:
    raise RuntimeError('JWT and OAuth session secrets must differ.')
APP_ENV = os.getenv('APP_ENV', 'production')
PUBLIC_ORIGIN = os.environ['PUBLIC_ORIGIN'].rstrip('/')
origin = urlsplit(PUBLIC_ORIGIN)
if origin.path or origin.query or origin.fragment or origin.username or not origin.netloc:
    raise RuntimeError('PUBLIC_ORIGIN must be an origin without a path.')
COOKIE_SECURE = APP_ENV != 'development'
if COOKIE_SECURE and origin.scheme != 'https':
    raise RuntimeError('Production requires an HTTPS PUBLIC_ORIGIN.')
if not COOKIE_SECURE and origin.hostname not in ('localhost', '127.0.0.1', '[::1]'):
    raise RuntimeError('Insecure development cookies are restricted to localhost.')
ACCESS_MINUTES = 15
REFRESH_DAYS = 30
ISSUER = 'campusbridge'
AUDIENCE = 'campusbridge-api'
REFRESH_COOKIE = 'cb_refresh'
CSRF_COOKIE = 'cb_csrf'
password_hasher = PasswordHash.recommended()
DUMMY_HASH = password_hasher.hash(secrets.token_urlsafe(32))
bearer = HTTPBearer(auto_error=False, bearerFormat='JWT')


def now():
    return datetime.now(timezone.utc)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def hash_password(password):
    return password_hasher.hash(password)


def verify_password(password, stored):
    try:
        if stored.startswith('pbkdf2_sha256$'):
            _, salt, expected = stored.split('$')
            actual = hashlib.pbkdf2_hmac('sha256', password.encode(), base64.urlsafe_b64decode(salt), 310_000)
            return hmac.compare_digest(actual, base64.urlsafe_b64decode(expected))
        return password_hasher.verify(password, stored)
    except (ValueError, TypeError, UnknownHashError):
        return False


def make_token(user_id, session_id):
    timestamp = now()
    return jwt.encode({'sub': str(user_id), 'sid': session_id, 'jti': str(uuid.uuid4()),
                       'iat': timestamp, 'nbf': timestamp, 'exp': timestamp + timedelta(minutes=ACCESS_MINUTES),
                       'iss': ISSUER, 'aud': AUDIENCE, 'type': 'access'}, JWT_SECRET, algorithm='HS256')


def decode_access(token):
    try:
        claims = jwt.decode(token, JWT_SECRET, algorithms=['HS256'], issuer=ISSUER, audience=AUDIENCE,
                            options={'require': ['exp', 'iat', 'nbf', 'sub', 'sid', 'jti', 'type', 'iss', 'aud']})
        if claims['type'] != 'access' or not isinstance(claims['sid'], str):
            raise ValueError()
        int(claims['sub'])
        return claims
    except (jwt.PyJWTError, ValueError, TypeError):
        raise HTTPException(401, 'Your session has expired. Please sign in again.', headers={'WWW-Authenticate': 'Bearer'})


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)):
    if not credentials:
        raise HTTPException(401, 'Sign in to continue.', headers={'WWW-Authenticate': 'Bearer'})
    claims = decode_access(credentials.credentials)
    session = db.get(AuthSession, claims['sid'])
    if not session or session.revoked or session.expires_at <= now() or session.user_id != int(claims['sub']):
        raise HTTPException(401, 'This session is no longer active.')
    user = db.get(User, session.user_id)
    if not user or not user.active:
        raise HTTPException(401, 'This account is unavailable.')
    return user


def require_roles(*roles):
    def checker(user: User = Depends(current_user)):
        if user.role not in roles:
            raise HTTPException(403, 'You do not have access to this feature.')
        return user
    return checker


def check_origin(request: Request):
    if request.headers.get('origin') != PUBLIC_ORIGIN:
        raise HTTPException(403, 'Untrusted request origin.')


def check_csrf(request, session):
    header = request.headers.get('x-csrf-token', '')
    cookie = request.cookies.get(CSRF_COOKIE, '')
    if not header or not hmac.compare_digest(header, cookie) or not hmac.compare_digest(digest(header), session.csrf_hash):
        raise HTTPException(403, 'Invalid CSRF token. Reload the page and try again.')


def set_cookies(response, raw, csrf, lifetime):
    response.set_cookie(REFRESH_COOKIE, raw, max_age=lifetime, httponly=True, secure=COOKIE_SECURE, samesite='lax', path='/api/auth')
    response.set_cookie(CSRF_COOKIE, csrf, max_age=lifetime, httponly=False, secure=COOKIE_SECURE, samesite='lax', path='/')
    response.headers['Cache-Control'] = 'no-store'


def clear_cookies(response):
    response.delete_cookie(REFRESH_COOKIE, path='/api/auth', secure=COOKIE_SECURE, httponly=True, samesite='lax')
    response.delete_cookie(CSRF_COOKIE, path='/', secure=COOKIE_SECURE, samesite='lax')
    response.headers['Cache-Control'] = 'no-store'


def start_session(db, user, response, remember=True):
    raw, csrf = secrets.token_urlsafe(48), secrets.token_urlsafe(32)
    lifetime = int(timedelta(days=REFRESH_DAYS if remember else 1).total_seconds())
    session = AuthSession(id=str(uuid.uuid4()), user_id=user.id, csrf_hash=digest(csrf), expires_at=now() + timedelta(seconds=lifetime))
    db.add(session)
    db.flush()
    db.add(RefreshToken(token_hash=digest(raw), session_id=session.id))
    db.commit()
    set_cookies(response, raw, csrf, lifetime)
    return {'access_token': make_token(user.id, session.id), 'token_type': 'bearer', 'expires_in': ACCESS_MINUTES * 60}


def refresh_session(request, response, db):
    check_origin(request)
    token = db.get(RefreshToken, digest(request.cookies.get(REFRESH_COOKIE, '')))
    if not token:
        raise HTTPException(401, 'Sign in to continue.')
    session = db.scalar(select(AuthSession).where(AuthSession.id == token.session_id).with_for_update())
    db.refresh(token)
    check_csrf(request, session)
    user = db.get(User, session.user_id)
    if token.used or session.revoked or session.expires_at <= now() or not user or not user.active:
        session.revoked = True
        db.commit()
        raise HTTPException(401, 'Session expired or refresh token reused. Sign in again.')
    token.used = True
    raw = secrets.token_urlsafe(48)
    db.add(RefreshToken(token_hash=digest(raw), session_id=session.id))
    db.commit()
    set_cookies(response, raw, request.cookies[CSRF_COOKIE], max(0, int((session.expires_at - now()).total_seconds())))
    return {'access_token': make_token(user.id, session.id), 'token_type': 'bearer', 'expires_in': ACCESS_MINUTES * 60}, user


def end_session(request, response, db):
    check_origin(request)
    token = db.get(RefreshToken, digest(request.cookies.get(REFRESH_COOKIE, '')))
    if token:
        session = db.scalar(select(AuthSession).where(AuthSession.id == token.session_id).with_for_update())
        check_csrf(request, session)
        session.revoked = True
        db.commit()
    elif request.headers.get('authorization', '').startswith('Bearer '):
        # Also revoke a live access session if the browser's refresh cookie was removed.
        claims = decode_access(request.headers['authorization'][7:])
        session = db.scalar(select(AuthSession).where(AuthSession.id == claims['sid']).with_for_update())
        if session and session.user_id == int(claims['sub']):
            session.revoked = True
            db.commit()
    clear_cookies(response)


def throttle_login(request, email, db):
    bucket = int(now().timestamp()) // 900
    for identity, limit in [(email.casefold(), 10), (request.client.host if request.client else 'unknown', 100)]:
        key = hmac.new(JWT_SECRET.encode(), f'{identity}:{bucket}'.encode(), hashlib.sha256).hexdigest()
        statement = insert(AuthRateLimit).values(key=key, attempts=1, expires_at=now()+timedelta(minutes=30))
        statement = statement.on_conflict_do_update(index_elements=['key'], set_={'attempts': AuthRateLimit.attempts+1}).returning(AuthRateLimit.attempts)
        count = db.scalar(statement)
        db.commit()
        if count > limit:
            raise HTTPException(429, 'Too many sign-in attempts. Try again in 15 minutes.', headers={'Retry-After': '900'})
    db.execute(delete(AuthRateLimit).where(AuthRateLimit.expires_at < now()))
    db.commit()
