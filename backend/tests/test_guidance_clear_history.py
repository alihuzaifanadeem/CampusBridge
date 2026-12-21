"""Bulk history clearing is scoped to closed consultations and the current participant."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import GuidanceRequest, User, engine


class GuidanceClearHistoryTests(unittest.TestCase):
    def test_complete_and_clear_only_own_closed_history(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    student = User(email=f"student-{uuid4()}@example.com", full_name="Student", password_hash="test", role="student")
                    other_student = User(email=f"student-{uuid4()}@example.com", full_name="Other student", password_hash="test", role="student")
                    faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Faculty", password_hash="test", role="faculty")
                    other_faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Other faculty", password_hash="test", role="faculty")
                    db.add_all([student, other_student, faculty, other_faculty])
                    db.flush()

                    def add(requester, teacher, status):
                        item = GuidanceRequest(requester_id=requester.id, faculty_id=teacher.id, topic=f"Consultation {status}", message="Please discuss my project.", requested_slot="Flexible", status=status)
                        db.add(item)
                        db.flush()
                        return item

                    cancelled = add(student, faculty, "cancelled")
                    declined = add(student, faculty, "declined")
                    completed = add(student, faculty, "approved")
                    active = add(student, faculty, "pending")
                    other_person = add(other_student, faculty, "completed")
                    other_teacher = add(student, other_faculty, "completed")

                    with self.assertRaises(HTTPException):
                        main.update_guidance(active.id, main.RequestStatusUpdate(status="completed"), db, student)
                    done = main.update_guidance(completed.id, main.RequestStatusUpdate(status="completed"), db, faculty)
                    self.assertEqual(done["status"], "completed")
                    with self.assertRaises(HTTPException):
                        main.update_guidance(completed.id, main.RequestStatusUpdate(status="cancelled"), db, student)

                    self.assertEqual(main.clear_guidance_history(db, student), {"cleared": 4})
                    self.assertEqual(main.clear_guidance_history(db, student), {"cleared": 0})
                    self.assertEqual([item["id"] for item in main.list_guidance(db, student)], [active.id])
                    self.assertEqual(len(main.list_guidance(db, faculty)), 5)
                    self.assertEqual(len(main.list_guidance(db, other_student)), 1)
                    self.assertEqual(len(main.list_guidance(db, other_faculty)), 1)

                    self.assertEqual(main.clear_guidance_history(db, faculty), {"cleared": 4})
                    for item in (cancelled, declined, completed):
                        self.assertIsNone(db.get(GuidanceRequest, item.id))
                    self.assertEqual([item["id"] for item in main.list_guidance(db, faculty)], [active.id])
                    self.assertEqual(len(main.list_guidance(db, other_student)), 1)
                    self.assertIsNotNone(db.get(GuidanceRequest, other_teacher.id))
                    self.assertIsNotNone(db.get(GuidanceRequest, other_person.id))

                    student_completed = add(student, faculty, "approved")
                    self.assertEqual(main.update_guidance(student_completed.id, main.RequestStatusUpdate(status="completed"), db, student)["status"], "completed")
                    self.assertEqual(main.delete_guidance_history(student_completed.id, db, student).status_code, 204)
                    self.assertEqual([item["id"] for item in main.list_guidance(db, student)], [active.id])
                    self.assertIn(student_completed.id, [item["id"] for item in main.list_guidance(db, faculty)])
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
