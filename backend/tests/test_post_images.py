"""Uploaded post images survive creation and appear in the feed response."""
import asyncio
from io import BytesIO
import unittest
from uuid import uuid4

from fastapi import UploadFile
from sqlalchemy.orm import Session

from app import main
from app.database import User, engine


class PostImageTests(unittest.TestCase):
    def test_uploaded_image_is_saved_with_post_and_returned_to_feed(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            uploaded_path = None
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    author = User(email=f"post-image-{uuid4()}@example.test", full_name="Image Test", password_hash="not-a-login", role="student")
                    db.add(author)
                    db.flush()

                    image = UploadFile(file=BytesIO(b"GIF89a"), filename="campus-photo.gif")
                    resource = asyncio.run(main.upload_post_resource(image, author))
                    uploaded_path = main.POST_RESOURCE_MEDIA_DIR / resource["url"].rsplit("/", 1)[-1]
                    self.assertTrue(uploaded_path.is_file())

                    post = main.create_post(main.PostCreate(title="Campus photo", content="An image from our campus event.", resources=[resource]), db, author)
                    self.assertEqual(post["resources"], [resource])
                    from_feed = next(item for item in main.list_posts(db=db, viewer=author) if item["id"] == post["id"])
                    self.assertEqual(from_feed["resources"], [resource])

                    text_post = main.create_post(main.PostCreate(title="Text post", content="A discussion without an image."), db, author)
                    self.assertEqual(text_post["resources"], [])
            finally:
                transaction.rollback()
                if uploaded_path:
                    uploaded_path.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
