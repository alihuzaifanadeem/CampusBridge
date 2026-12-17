"""Post views and reactions are account-specific and persist in PostgreSQL."""
import unittest
from uuid import uuid4

from sqlalchemy.orm import Session

from app import main
from app.database import Post, PostLike, PostView, User, engine


class PostEngagementTests(unittest.TestCase):
    def test_unique_views_and_reaction_changes(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    first = User(email=f"engagement-first-{uuid4()}@example.test", full_name="First", password_hash="not-a-login", role="student")
                    second = User(email=f"engagement-second-{uuid4()}@example.test", full_name="Second", password_hash="not-a-login", role="student")
                    db.add_all([first, second])
                    db.flush()
                    post = Post(author_id=first.id, title="Engagement test post", content="Testing unique views and reactions.")
                    db.add(post)
                    db.flush()
                    first_id, second_id, post_id = first.id, second.id, post.id

                    self.assertEqual(main.post_dict(db, post, first)["views"], 0)
                    self.assertEqual(main.record_post_view(post_id, db, first)["views"], 1)
                    self.assertEqual(main.record_post_view(post_id, db, first)["views"], 1)
                    self.assertEqual(main.record_post_view(post_id, db, second)["views"], 2)
                    self.assertEqual(main.post_dict(db, post, first)["views"], 2)
                    self.assertTrue(main.post_dict(db, post, first)["viewed"])

                    self.assertEqual(main.set_post_reaction(post_id, main.PostReactionUpdate(reaction="love"), db, first)["like_count"], 1)
                    self.assertEqual(main.set_post_reaction(post_id, main.PostReactionUpdate(reaction="celebrate"), db, first)["like_count"], 1)
                    self.assertEqual(main.post_dict(db, post, first)["reaction"], "celebrate")
                    self.assertIsNone(main.post_dict(db, post, second)["reaction"])

                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    self.assertIsNotNone(db.get(PostView, (first_id, post_id)))
                    self.assertIsNotNone(db.get(PostView, (second_id, post_id)))
                    self.assertEqual(db.get(PostLike, (first_id, post_id)).reaction, "celebrate")
                    self.assertIsNone(db.get(PostLike, (second_id, post_id)))
                    main.set_post_reaction(post_id, main.PostReactionUpdate(reaction="none"), db, db.get(User, first_id))
                    self.assertIsNone(db.get(PostLike, (first_id, post_id)))
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
