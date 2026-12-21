"""New consultation requests must fit the selected faculty schedule."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import User, engine


class GuidanceCreateScheduleTests(unittest.TestCase):
    def test_published_hours_and_unscheduled_fallback(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    student = User(email=f"student-{uuid4()}@example.com", full_name="Student", password_hash="test", role="student")
                    faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Faculty", password_hash="test", role="faculty", verified=True, active=True, schedule=[
                        {"day": "Monday", "start_time": "10:00", "end_time": "13:00", "kind": "consultation"},
                        {"day": "Tuesday", "start_time": "10:00", "end_time": "12:00", "kind": "teaching"},
                        {"day": "Wednesday", "off": True},
                        {"day": "Wednesday", "start_time": "10:00", "end_time": "12:00", "kind": "consultation"},
                    ])
                    no_schedule = User(email=f"faculty-{uuid4()}@example.com", full_name="Unscheduled", password_hash="test", role="faculty", verified=True, active=True, schedule=[])
                    db.add_all([student, faculty, no_schedule])
                    db.flush()

                    def send(target, slot):
                        return main.create_guidance(main.GuidanceCreate(faculty_id=target.id, topic="Project review", message="Please review my project.", requested_slot=slot), db, student)

                    for slot in ("Flexible", "Flexible · 10:00", "Monday at 13:00", "Monday at 12:45", "Tuesday at 10:00", "Wednesday at 10:00", "Friday at 10:00", "Monday at 25:00", "Monday morning"):
                        with self.subTest(slot=slot), self.assertRaises(HTTPException) as raised:
                            send(faculty, slot)
                        self.assertEqual(raised.exception.status_code, 400)
                    created = send(faculty, "Monday at 12:30")
                    self.assertEqual(created["requested_slot"], "Monday at 12:30")

                    for slot in ("Flexible", "Flexible · 13:00", "Monday at 08:30", "Friday at 17:30"):
                        with self.subTest(slot=slot):
                            self.assertEqual(send(no_schedule, slot)["requested_slot"], slot)
                    for slot in ("Saturday at 10:00", "Monday at 18:00", "Flexible · 18:00"):
                        with self.subTest(slot=slot), self.assertRaises(HTTPException) as raised:
                            send(no_schedule, slot)
                        self.assertEqual(raised.exception.status_code, 400)
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
