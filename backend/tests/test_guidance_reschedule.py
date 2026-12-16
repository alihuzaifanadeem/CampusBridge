"""Faculty must propose a real consultation slot before a request is rescheduled."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import GuidanceRequest, User, engine


class GuidanceRescheduleTests(unittest.TestCase):
    def test_reschedule_requires_a_slot_inside_published_hours(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    student = User(email=f"student-{uuid4()}@example.com", full_name="Student", password_hash="test", role="student")
                    faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Faculty", password_hash="test", role="faculty", schedule=[
                        {"day": "Monday", "start_time": "10:00", "end_time": "11:00", "kind": "consultation", "label": "Office hours"},
                        {"day": "Tuesday", "off": True},
                    ])
                    db.add_all([student, faculty])
                    db.flush()
                    request = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="Project review", message="Please review my proposal.", requested_slot="Flexible")
                    db.add(request)
                    db.flush()

                    for change in (
                        {"status": "rescheduled"},
                        {"status": "rescheduled", "suggested_day": "Tuesday", "suggested_time": "10:00"},
                        {"status": "rescheduled", "suggested_day": "Monday", "suggested_time": "10:45"},
                    ):
                        with self.assertRaises(HTTPException):
                            main.update_guidance(request.id, main.RequestStatusUpdate(**change), db, faculty)
                        self.assertEqual(request.status, "pending")

                    proposed = main.update_guidance(request.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Monday", suggested_time="10:30"), db, faculty)
                    self.assertEqual(proposed["status"], "rescheduled")
                    self.assertEqual((proposed["suggested_day"], proposed["suggested_time"]), ("Monday", "10:30"))
                    self.assertEqual(proposed["requested_slot"], "Flexible")

                    counter = main.update_guidance(request.id, main.RequestStatusUpdate(requested_slot="Wednesday at 14:00"), db, student)
                    self.assertEqual(counter["status"], "pending")
                    self.assertEqual((counter["suggested_day"], counter["suggested_time"]), ("", ""))
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
