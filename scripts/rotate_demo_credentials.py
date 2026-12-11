"""Replace only the known historical demo password; save replacements privately.

Executed on the host after the secured Docker stack is running.
"""
import json
import os
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
code = r'''
import json, secrets
from sqlalchemy import select, update
from app.database import SessionLocal, User
from app.database.models import AuthSession
from app.security import verify_password, hash_password
# Historical public demo credential; used only to identify and retire weak accounts.
legacy = ''.join(['CampusBridge', str(2026), '!'])
changed = []
with SessionLocal() as db:
    for user in db.scalars(select(User)).all():
        if verify_password(legacy, user.password_hash):
            password = secrets.token_urlsafe(24)
            user.password_hash = hash_password(password)
            db.execute(update(AuthSession).where(AuthSession.user_id == user.id).values(revoked=True))
            changed.append({'email': user.email, 'password': password})
    db.commit()
print(json.dumps(changed))
'''
result = subprocess.run(['docker', 'compose', 'exec', '-T', 'api', 'python', '-'], cwd=root, input=code, capture_output=True, text=True)
if result.returncode:
    raise SystemExit('Credential rotation failed. No credentials have been printed.')
accounts = json.loads(result.stdout)
if accounts:
    folder = root / '.local'
    folder.mkdir(exist_ok=True)
    path = folder / 'account-credentials.json'
    previous = json.loads(path.read_text()) if path.exists() else []
    path.write_text(json.dumps(previous + accounts, indent=2))
    if os.name == 'nt':
        identity = os.environ.get('USERDOMAIN', '.') + '\\' + os.environ['USERNAME']
        result = subprocess.run(['icacls', str(path), '/inheritance:r', '/grant:r', identity + ':(F)', 'SYSTEM:(F)'], capture_output=True)
        if result.returncode:
            raise SystemExit('Credentials were saved. Restrict the private file permissions before sharing this computer.')
    else:
        path.chmod(0o600)
    print(f'Replaced {len(accounts)} public demo passwords. New credentials are in ignored .local/account-credentials.json.')
else:
    print('No accounts use the historical demo password.')
