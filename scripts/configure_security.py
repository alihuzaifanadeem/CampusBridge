"""Generate local secrets and optionally rotate the existing Docker database password.

Run with --rotate-existing when upgrading this project's existing PostgreSQL volume.
Secret values are never printed or passed as command-line arguments.
"""
import argparse
import os
from pathlib import Path
import secrets
import subprocess

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--rotate-existing', action='store_true')
args = parser.parse_args()
path = root / '.env'
values = {}
if path.exists():
    values = dict(line.split('=', 1) for line in path.read_text().splitlines() if '=' in line and not line.startswith('#'))
for name in ('JWT_SECRET', 'OAUTH_SESSION_SECRET', 'APP_DB_PASSWORD'):
    if len(values.get(name, '')) < 43:
        values[name] = secrets.token_urlsafe(48)
if args.rotate_existing or len(values.get('POSTGRES_PASSWORD', '')) < 43:
    values['POSTGRES_PASSWORD'] = secrets.token_urlsafe(48)
values.pop('SECRET_KEY', None)
values.setdefault('PUBLIC_ORIGIN', 'https://your-domain.example')
values.setdefault('PUBLIC_HOST', 'your-domain.example')
if args.rotate_existing:
    result = subprocess.run(['docker', 'ps', '-q', '--filter', 'label=com.docker.compose.service=database', '--filter', 'label=com.docker.compose.project=fypchatgptversion'], capture_output=True, text=True, check=True)
    containers = result.stdout.strip().splitlines()
    if len(containers) != 1:
        raise SystemExit('Start the existing CampusBridge database before rotating its password.')
    sql = "ALTER ROLE campusbridge PASSWORD '" + values['POSTGRES_PASSWORD'] + "';\n"
    result = subprocess.run(['docker', 'exec', '-i', containers[0], 'psql', '-U', 'campusbridge', '-d', 'campusbridge', '-v', 'ON_ERROR_STOP=1'], input=sql, text=True, capture_output=True)
    if result.returncode:
        raise SystemExit('Database rotation failed. No configuration was changed; inspect the database locally.')
path.write_text(''.join(f'{key}={value}\n' for key, value in values.items()))
if os.name != 'nt':
    path.chmod(0o600)
else:
    identity = os.environ.get('USERDOMAIN', '.') + '\\' + os.environ['USERNAME']
    result = subprocess.run(['icacls', str(path), '/inheritance:r', '/grant:r', identity + ':(F)', 'SYSTEM:(F)'], capture_output=True)
    if result.returncode:
        raise SystemExit('Secrets were saved, but file permissions could not be restricted. Check .env permissions locally.')
print('Independent secrets saved in ignored .env. ' + ('Existing database password rotated.' if args.rotate_existing else 'For an existing database, rerun with --rotate-existing.'))
