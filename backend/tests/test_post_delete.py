"""Authors can remove their posts; other members cannot."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import Post, User, engine


class PostDeleteTests(unittest.TestCase):
    def test_author_only_delete_removes_post_and_comments(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    author = User(email=f"post-author-{uuid4()}@example.test", full_name="Author", password_hash="unused", role="student")
                    other = User(email=f"post-other-{uuid4()}@example.test", full_name="Other", password_hash="unused", role="student")
                    db.add_all([author, other])
                    db.flush()
                    created = main.create_post(main.PostCreate(title="Own post", content="Discussion content"), db, author)
                    post_id = created["id"]
                    main.create_comment(post_id, main.CommentCreate(content="A reply"), db, other)

                    with self.assertRaises(HTTPException) as denied:
                        main.delete_post(post_id, db, other)
                    self.assertEqual(denied.exception.status_code, 403)
                    self.assertIsNotNone(db.get(Post, post_id))

                    result = main.delete_post(post_id, db, author)
                    self.assertEqual(result.status_code, 204)
                    self.assertIsNone(db.get(Post, post_id))
                    self.assertFalse(any(item["id"] == post_id for item in main.list_posts(db=db, viewer=author)))
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
