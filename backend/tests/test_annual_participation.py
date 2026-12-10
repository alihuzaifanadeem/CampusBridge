"""Run inside the API container; persistence checks roll back all test data."""
import unittest
from datetime import datetime, timezone
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.main import ProfileUpdate, update_me, user_dict
from app.database import User, engine


class AnnualParticipationTests(unittest.TestCase):
    def test_rejects_invalid_records(self):
        year = datetime.now(timezone.utc).year
        invalid = [
            [{"year": year, "count": -1}],
            [{"year": year, "count": 1.5}],
            [{"year": year + 1, "count": 1}],
            [{"year": year, "count": 1}, {"year": year, "count": 2}],
            [{"year": "", "count": 1}],
            None,
        ]
        for records in invalid:
            with self.subTest(records=records), self.assertRaises(ValidationError):
                ProfileUpdate(athletics={"annual_competitions": records})

    def test_profile_save_round_trip_and_clear(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    user = User(email=f"annual-test-{uuid4()}@example.test", full_name="Participation Test",
                                password_hash="not-a-login", role="student")
                    db.add(user)
                    db.flush()
                    body = ProfileUpdate(athletics={"university_representative": True,
                        "sports": [{"name": "Swimming", "competitions": 3}],
                        "annual_competitions": [{"year": 2025, "count": 0}, {"year": 2024, "count": 3}]})
                    update_me(body, db=db, user=user)
                    db.expire_all()
                    saved = user_dict(db.get(User, user.id))["athletics"]
                    self.assertEqual(saved["annual_competitions"], [{"year": 2024, "count": 3}, {"year": 2025, "count": 0}])
                    self.assertEqual(saved["years_active"], 1)
                    self.assertEqual(saved["sports"][0]["name"], "Swimming")
                    update_me(ProfileUpdate(athletics={**saved, "annual_competitions": []}), db=db, user=user)
                    db.expire_all()
                    self.assertEqual(user.athletics["annual_competitions"], [])
                    self.assertEqual(user.athletics["years_active"], 0)
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
