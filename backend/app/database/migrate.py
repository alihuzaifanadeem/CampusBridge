"""One-shot schema migration using the database owner, never the API role."""
import os
from sqlalchemy import text
from .connection import Base, engine
from . import models  # register metadata


def repair_legacy_guidance_requests(connection):
    """Older releases could mark a request rescheduled without recording a time."""
    return connection.execute(text("""
        UPDATE guidance_requests
        SET status = 'pending'
        WHERE status = 'rescheduled'
          AND (suggested_day = '' OR suggested_time = '')
    """)).rowcount


def migrate():
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        for statement in (
            "ALTER TABLE account_requests ADD COLUMN IF NOT EXISTS student_id VARCHAR(80) NOT NULL DEFAULT ''",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_filename VARCHAR(80) NOT NULL DEFAULT ''",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS athletics JSONB NOT NULL DEFAULT '{}'::jsonb",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_cover JSONB NOT NULL DEFAULT '{}'::jsonb",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS academic_progress JSONB NOT NULL DEFAULT '{}'::jsonb",
            "ALTER TABLE guidance_requests ADD COLUMN IF NOT EXISTS suggested_day VARCHAR(12) NOT NULL DEFAULT ''",
            "ALTER TABLE guidance_requests ADD COLUMN IF NOT EXISTS suggested_time VARCHAR(5) NOT NULL DEFAULT ''",
            "ALTER TABLE guidance_requests ADD COLUMN IF NOT EXISTS requester_hidden BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE guidance_requests ADD COLUMN IF NOT EXISTS faculty_hidden BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE post_likes ADD COLUMN IF NOT EXISTS reaction VARCHAR(20) NOT NULL DEFAULT 'like'",
        ):
            connection.execute(text(statement))
        repair_legacy_guidance_requests(connection)
        password = os.environ['APP_DB_PASSWORD']
        if len(password) < 32 or not all(c.isalnum() or c in '-_' for c in password):
            raise RuntimeError('APP_DB_PASSWORD must be a strong URL-safe generated secret.')
        if not connection.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = 'campusbridge_app'")):
            connection.execute(text('CREATE ROLE campusbridge_app LOGIN'))
        # Password is restricted to URL-safe characters above; never log statements.
        connection.exec_driver_sql("ALTER ROLE campusbridge_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '" + password + "'")
        connection.execute(text('REVOKE CREATE ON SCHEMA public FROM PUBLIC'))
        connection.execute(text('GRANT USAGE ON SCHEMA public TO campusbridge_app'))
        connection.execute(text('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO campusbridge_app'))
        connection.execute(text('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO campusbridge_app'))
        connection.execute(text('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO campusbridge_app'))
        connection.execute(text('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO campusbridge_app'))


if __name__ == '__main__':
    migrate()
    print('Schema migrated; restricted API database role configured.')
