"""Banner ownership checks against PostgreSQL with rolled-back test users."""
import asyncio
import base64
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from app import main
from app.database import User, engine


class ProfileCoverTests(unittest.TestCase):
    def test_only_personal_authenticated_write_route_exists(self):
        routes = {route.path: route for route in main.app.routes}
        self.assertNotIn('/api/admin/profile-cover', routes)
        self.assertNotIn('/api/profile-cover', routes)
        dependencies = routes['/api/auth/me/profile-cover'].dependant.dependencies
        self.assertIn(main.current_user, [item.call for item in dependencies])

    def test_upload_save_remove_and_account_isolation(self):
        png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN1sAAAAASUVORK5CYII=')
        with engine.connect() as connection, tempfile.TemporaryDirectory() as directory:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode='create_savepoint') as db, patch.object(main, 'PROFILE_COVER_MEDIA_DIR', Path(directory)):
                    owners = [User(email=f'banner-{uuid4()}@example.test', full_name='Banner Test', password_hash='not-a-login', role=role) for role in ['student', 'admin']]
                    db.add_all(owners)
                    db.flush()

                    def save(owner, theme, image=None, remove=False):
                        return asyncio.run(main.update_profile_cover(theme=theme, width=1600, height=300, image=image, remove_image=remove, db=db, actor=owner))

                    first = save(owners[0], 'teal', UploadFile(filename='banner.png', file=io.BytesIO(png)))
                    second = save(owners[1], 'violet', UploadFile(filename='banner.png', file=io.BytesIO(png)))
                    db.expire_all()
                    self.assertEqual(main.user_dict(owners[0])['profile_cover'], first)
                    self.assertEqual(main.user_dict(owners[1])['profile_cover'], second)
                    self.assertNotEqual(first['image_url'], second['image_url'])
                    self.assertEqual(Path(main.get_profile_cover_image(owners[0].id, db).path).read_bytes(), png)
                    first_file = owners[0].profile_cover['image_filename']
                    second_file = owners[1].profile_cover['image_filename']
                    removed = save(owners[0], 'blue', remove=True)
                    self.assertIsNone(removed['image_url'])
                    self.assertFalse((Path(directory) / first_file).exists())
                    self.assertTrue((Path(directory) / second_file).exists())
                    self.assertEqual(main.profile_cover_dict(owners[1]), second)
                    with self.assertRaises(HTTPException) as error:
                        save(owners[0], 'blue', UploadFile(filename='bad.png', file=io.BytesIO(b'not an image')))
                    self.assertEqual(error.exception.status_code, 415)
            finally:
                transaction.rollback()


if __name__ == '__main__':
    unittest.main()
