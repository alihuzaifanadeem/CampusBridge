"""Notification inbox state stays with the account across database sessions."""
import unittest
from uuid import uuid4

from sqlalchemy.orm import Session

from app import main
from app.database import NotificationDismissed, NotificationRead, User, engine


class NotificationReadTests(unittest.TestCase):
    def test_read_receipts_are_persistent_and_private_to_each_user(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    first = User(email=f"notification-first-{uuid4()}@example.test", full_name="First", password_hash="not-a-login", role="student")
                    second = User(email=f"notification-second-{uuid4()}@example.test", full_name="Second", password_hash="not-a-login", role="student")
                    db.add_all([first, second])
                    db.flush()
                    first_id, second_id = first.id, second.id

                    keys = ["welcome", "g-42-rescheduled"]
                    main.mark_notifications_read(main.NotificationReadUpdate(keys=keys), db, first)
                    main.mark_notifications_read(main.NotificationReadUpdate(keys=keys), db, first)
                    self.assertCountEqual(main.list_read_notifications(db, first)["keys"], keys)
                    self.assertEqual(main.list_read_notifications(db, second)["keys"], [])

                    main.dismiss_notifications(main.NotificationReadUpdate(keys=["welcome"]), db, first)
                    main.dismiss_notifications(main.NotificationReadUpdate(keys=["welcome"]), db, first)
                    self.assertEqual(main.list_dismissed_notifications(db, first)["keys"], ["welcome"])
                    self.assertEqual(main.list_dismissed_notifications(db, second)["keys"], [])
                    self.assertCountEqual(main.list_read_notifications(db, first)["keys"], keys)

                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    self.assertIsNotNone(db.get(NotificationRead, (first_id, "welcome")))
                    self.assertIsNone(db.get(NotificationRead, (second_id, "welcome")))
                    self.assertIsNotNone(db.get(NotificationDismissed, (first_id, "welcome")))
                    self.assertIsNone(db.get(NotificationDismissed, (second_id, "welcome")))
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
