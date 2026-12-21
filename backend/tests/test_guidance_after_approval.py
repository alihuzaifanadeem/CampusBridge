"""Approved consultations can be changed and history is private to each participant."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import GuidanceRequest, User, engine


class GuidanceAfterApprovalTests(unittest.TestCase):
    def test_reschedule_cancel_and_remove_history(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    student = User(email=f"student-{uuid4()}@example.com", full_name="Student", password_hash="test", role="student")
                    other = User(email=f"student-{uuid4()}@example.com", full_name="Other", password_hash="test", role="student")
                    faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Faculty", password_hash="test", role="faculty", schedule=[
                        {"day": "Monday", "start_time": "10:00", "end_time": "12:00", "kind": "consultation"},
                        {"day": "Tuesday", "start_time": "14:00", "end_time": "15:00", "kind": "consultation"},
                    ])
                    db.add_all([student, other, faculty])
                    db.flush()
                    item = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="Project review", message="Please review my project.", requested_slot="Monday at 10:00", suggested_day="Monday", suggested_time="10:00", status="approved")
                    db.add(item)
                    db.flush()

                    with self.assertRaises(HTTPException):
                        main.delete_guidance_history(item.id, db, student)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(item.id, main.RequestStatusUpdate(preferred_day="Monday", preferred_time="10:00"), db, student)
                    changed = main.update_guidance(item.id, main.RequestStatusUpdate(preferred_day="Tuesday", preferred_time="14:00"), db, student)
                    self.assertEqual((changed["status"], changed["requested_slot"], changed["suggested_day"]), ("pending", "Tuesday at 14:00", ""))
                    approved = main.update_guidance(item.id, main.RequestStatusUpdate(status="approved", suggested_day="Tuesday", suggested_time="14:00"), db, faculty)
                    self.assertEqual(approved["status"], "approved")
                    with self.assertRaises(HTTPException):
                        main.update_guidance(item.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Tuesday", suggested_time="14:00"), db, faculty)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(item.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Tuesday", suggested_time="14:45"), db, faculty)
                    proposed = main.update_guidance(item.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Monday", suggested_time="11:00"), db, faculty)
                    self.assertEqual((proposed["status"], proposed["suggested_day"]), ("rescheduled", "Monday"))
                    accepted = main.update_guidance(item.id, main.RequestStatusUpdate(status="approved"), db, student)
                    self.assertEqual(accepted["status"], "approved")
                    cancelled = main.update_guidance(item.id, main.RequestStatusUpdate(status="cancelled"), db, faculty)
                    self.assertEqual(cancelled["status"], "cancelled")
                    with self.assertRaises(HTTPException):
                        main.update_guidance(item.id, main.RequestStatusUpdate(preferred_day="Tuesday", preferred_time="14:00"), db, student)
                    with self.assertRaises(HTTPException):
                        main.delete_guidance_history(item.id, db, other)
                    self.assertEqual(main.delete_guidance_history(item.id, db, student).status_code, 204)
                    self.assertEqual(main.list_guidance(db, student), [])
                    self.assertEqual(len(main.list_guidance(db, faculty)), 1)
                    self.assertEqual(main.delete_guidance_history(item.id, db, faculty).status_code, 204)
                    self.assertIsNone(db.get(GuidanceRequest, item.id))

                    no_schedule = User(email=f"faculty-{uuid4()}@example.com", full_name="Unscheduled", password_hash="test", role="faculty", schedule=[])
                    db.add(no_schedule)
                    db.flush()
                    fallback = GuidanceRequest(requester_id=student.id, faculty_id=no_schedule.id, topic="Fallback", message="Please discuss a topic.", requested_slot="Flexible", suggested_day="Monday", suggested_time="10:00", status="approved")
                    db.add(fallback)
                    db.flush()
                    with self.assertRaises(HTTPException):
                        main.update_guidance(fallback.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Sunday", suggested_time="10:00"), db, no_schedule)
                    self.assertEqual(main.update_guidance(fallback.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Tuesday", suggested_time="11:00"), db, no_schedule)["status"], "rescheduled")
                    self.assertEqual(main.update_guidance(fallback.id, main.RequestStatusUpdate(status="cancelled"), db, student)["status"], "cancelled")
                    directly_cancelled = GuidanceRequest(requester_id=student.id, faculty_id=no_schedule.id, topic="Cancel approved", message="Please discuss another topic.", requested_slot="Flexible", suggested_day="Monday", suggested_time="10:00", status="approved")
                    db.add(directly_cancelled)
                    db.flush()
                    self.assertEqual(main.update_guidance(directly_cancelled.id, main.RequestStatusUpdate(status="cancelled"), db, student)["status"], "cancelled")
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
