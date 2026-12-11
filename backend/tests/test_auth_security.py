import base64
import hashlib
import secrets
import unittest
from datetime import timedelta
from unittest.mock import patch
from unittest.mock import AsyncMock
from urllib.parse import urlsplit, parse_qs
from uuid import uuid4

import jwt
from fastapi import Response
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.database import User, engine, get_db
from app.database.models import RefreshToken
from app import security
from app import oauth as oauth_module
from authlib.integrations.starlette_client import OAuth


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode='create_savepoint')
        self.password = secrets.token_urlsafe(24)
        self.user = User(email=f'auth-{uuid4()}@example.org', full_name='Auth Test', role='student',
                         password_hash=security.hash_password(self.password), active=True)
        self.db.add(self.user)
        self.db.flush()
        app.dependency_overrides[get_db] = lambda: self.db
        self.client = TestClient(app, base_url=security.PUBLIC_ORIGIN)
        self.client.headers['Origin'] = security.PUBLIC_ORIGIN

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def login(self):
        response = self.client.post('/api/auth/login', json={'email': self.user.email, 'password': self.password})
        self.assertEqual(response.status_code, 200, response.text)
        return response

    def csrf(self):
        return {'X-CSRF-Token': self.client.cookies.get('cb_csrf')}

    def test_jwt_password_hash_cookie_and_permissions(self):
        response = self.login()
        token = response.json()['access_token']
        self.assertEqual(len(token.split('.')), 3)
        claims = security.decode_access(token)
        self.assertEqual(claims['sub'], str(self.user.id))
        self.assertEqual(claims['exp'] - claims['iat'], 900)
        self.assertTrue(self.user.password_hash.startswith('$argon2'))
        self.assertIn('HttpOnly', response.headers.get_list('set-cookie')[0])
        self.assertNotIn('refresh_token', response.json())
        raw = self.client.cookies['cb_refresh']
        self.assertIsNotNone(self.db.get(RefreshToken, security.digest(raw)))
        self.assertIsNone(self.db.get(RefreshToken, raw))
        self.assertEqual(self.client.get('/api/admin/users', headers={'Authorization': f'Bearer {token}'}).status_code, 403)

    def test_refresh_rotation_and_replay_revoke_access(self):
        access = self.login().json()['access_token']
        old = self.client.cookies['cb_refresh']
        refreshed = self.client.post('/api/auth/refresh', headers=self.csrf())
        self.assertEqual(refreshed.status_code, 200, refreshed.text)
        self.assertNotEqual(old, self.client.cookies['cb_refresh'])
        new_access = refreshed.json()['access_token']
        self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': f'Bearer {new_access}'}).status_code, 200)
        replay = self.client.post('/api/auth/refresh', headers={**self.csrf(), 'Cookie': f'cb_refresh={old}; cb_csrf={self.client.cookies["cb_csrf"]}'})
        self.assertEqual(replay.status_code, 401)
        for token in (access, new_access):
            self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': f'Bearer {token}'}).status_code, 401)

    def test_logout_revokes_access_and_refresh(self):
        access = self.login().json()['access_token']
        self.assertEqual(self.client.post('/api/auth/logout', headers=self.csrf()).status_code, 200)
        self.assertIsNone(self.client.cookies.get('cb_refresh'))
        self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': f'Bearer {access}'}).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/refresh').status_code, 401)

    def test_logout_without_refresh_cookie_revokes_bearer_session(self):
        access = self.login().json()['access_token']
        self.client.cookies.clear()
        response = self.client.post('/api/auth/logout', headers={'Authorization': f'Bearer {access}'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': f'Bearer {access}'}).status_code, 401)

    def test_oauth_pkce_state_and_no_automatic_email_linking(self):
        registry = OAuth()
        provider = registry.register('google', client_id='test-client', client_secret='test-secret',
            authorize_url='https://identity.example/authorize', access_token_url='https://identity.example/token',
            client_kwargs={'scope': 'openid email profile', 'code_challenge_method': 'S256'})
        with patch.object(oauth_module, 'client_for', return_value=provider):
            response = self.client.get('/api/auth/oauth/google/login', follow_redirects=False)
            self.assertEqual(response.status_code, 302)
            query = parse_qs(urlsplit(response.headers['location']).query)
            self.assertEqual(query['code_challenge_method'], ['S256'])
            self.assertTrue(query['code_challenge'][0])
            self.assertTrue(query['nonce'][0])
            self.assertTrue(query['state'][0])
            invalid = self.client.get('/api/auth/oauth/google/callback?state=wrong&code=test', follow_redirects=False)
            self.assertEqual(invalid.status_code, 303)
            self.assertIn('oauth_error=failed', invalid.headers['location'])
            with patch.object(provider, 'authorize_access_token', AsyncMock(return_value={'userinfo': {'sub': 'unlinked-subject', 'email': self.user.email, 'email_verified': True}})):
                unlinked = self.client.get('/api/auth/oauth/google/callback?code=test', follow_redirects=False)
                self.assertEqual(unlinked.status_code, 303)
                self.assertIn('oauth_error=link_required', unlinked.headers['location'])
                self.assertIsNone(self.client.cookies.get('cb_refresh'))

    def test_csrf_and_origin_required(self):
        self.login()
        self.assertEqual(self.client.post('/api/auth/refresh').status_code, 403)
        self.assertEqual(self.client.post('/api/auth/logout').status_code, 403)
        self.assertEqual(self.client.post('/api/auth/refresh', headers={**self.csrf(), 'Origin': 'https://evil.example'}).status_code, 403)
        self.assertEqual(self.client.post('/api/auth/refresh', headers=self.csrf()).status_code, 200)

    def test_tampered_expired_wrong_audience_and_algorithm_rejected(self):
        access = self.login().json()['access_token']
        claims = security.decode_access(access)
        invalid = [access + 'broken', jwt.encode({**claims, 'exp': int((security.now()-timedelta(minutes=1)).timestamp())}, security.JWT_SECRET, algorithm='HS256'),
                   jwt.encode({**claims, 'aud': 'other-api'}, security.JWT_SECRET, algorithm='HS256'),
                   jwt.encode(claims, '', algorithm='none'),
                   jwt.encode({**claims, 'type': 'refresh'}, security.JWT_SECRET, algorithm='HS256')]
        for token in invalid:
            with self.subTest(token_type=token[:12]):
                self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': f'Bearer {token}'}).status_code, 401)

    def test_password_upgrade_and_disabled_account(self):
        self.assertFalse(security.verify_password('anything', 'invalid-hash'))
        salt = secrets.token_bytes(16)
        derived = hashlib.pbkdf2_hmac('sha256', self.password.encode(), salt, 310000)
        self.user.password_hash = 'pbkdf2_sha256$' + base64.urlsafe_b64encode(salt).decode() + '$' + base64.urlsafe_b64encode(derived).decode()
        self.db.flush()
        access = self.login().json()['access_token']
        self.assertTrue(self.user.password_hash.startswith('$argon2'))
        self.user.active = False
        self.db.commit()
        self.assertEqual(self.client.get('/api/auth/me', headers={'Authorization': f'Bearer {access}'}).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/refresh', headers=self.csrf()).status_code, 401)

    def test_login_rate_limit(self):
        for _ in range(10):
            self.assertEqual(self.client.post('/api/auth/login', json={'email': self.user.email, 'password': 'wrong'}).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/login', json={'email': self.user.email, 'password': self.password}).status_code, 429)

    def test_production_cookie_flags_and_unconfigured_oauth(self):
        response = Response()
        with patch.object(security, 'COOKIE_SECURE', True):
            security.set_cookies(response, 'test-refresh', 'test-csrf', 100)
        self.assertIn('Secure', response.headers.getlist('set-cookie')[0])
        self.assertIn('HttpOnly', response.headers.getlist('set-cookie')[0])
        self.assertIn('SameSite=lax', response.headers.getlist('set-cookie')[0])
        self.assertEqual(self.client.get('/api/auth/oauth/unconfigured/login').status_code, 404)
        self.assertEqual(self.client.post('/api/auth/oauth/google/link', headers=self.csrf() if self.client.cookies.get('cb_csrf') else {}).status_code, 401)


if __name__ == '__main__':
    unittest.main()
