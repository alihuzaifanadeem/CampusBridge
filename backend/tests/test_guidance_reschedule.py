"""Faculty must propose a real consultation slot before a request is rescheduled."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import GuidanceRequest, User, engine
from app.database.migrate import repair_legacy_guidance_requests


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
                        {"day": "Thursday", "time": "03:00 PM", "kind": "consultation", "label": "Student consultations"},
                    ])
                    db.add_all([student, faculty])
                    db.flush()
                    request = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="Project review", message="Please review my proposal.", requested_slot="Flexible")
                    db.add(request)
                    db.flush()

                    approval_request = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="Flexible afternoon", message="Can we meet at one?", requested_slot="Flexible · 10:00")
                    db.add(approval_request)
                    db.flush()
                    for change in (
                        {"status": "approved"},
                        {"status": "approved", "suggested_day": "Tuesday", "suggested_time": "10:00"},
                        {"status": "approved", "suggested_day": "Monday", "suggested_time": "10:30"},
                    ):
                        with self.assertRaises(HTTPException):
                            main.update_guidance(approval_request.id, main.RequestStatusUpdate(**change), db, faculty)
                        self.assertEqual(approval_request.status, "pending")
                    confirmed = main.update_guidance(approval_request.id, main.RequestStatusUpdate(status="approved", suggested_day="Monday", suggested_time="10:00"), db, faculty)
                    self.assertEqual((confirmed["status"], confirmed["suggested_day"], confirmed["suggested_time"]), ("approved", "Monday", "10:00"))

                    specific_day_request = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="Monday review", message="Can we meet on Monday?", requested_slot="Monday at 10:00")
                    db.add(specific_day_request)
                    db.flush()
                    with self.assertRaises(HTTPException):
                        main.update_guidance(specific_day_request.id, main.RequestStatusUpdate(status="approved", suggested_day="Thursday", suggested_time="15:00"), db, faculty)

                    unscheduled_faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Faculty without a schedule", password_hash="test", role="faculty", schedule=[])
                    db.add(unscheduled_faculty)
                    db.flush()
                    free_day_request = GuidanceRequest(requester_id=student.id, faculty_id=unscheduled_faculty.id, topic="Flexible day", message="Can we meet at one?", requested_slot="Flexible · 13:00")
                    db.add(free_day_request)
                    db.flush()
                    for day, time in (("Saturday", "13:00"), ("Sunday", "13:00"), ("Wednesday", "14:00")):
                        with self.assertRaises(HTTPException):
                            main.update_guidance(free_day_request.id, main.RequestStatusUpdate(status="approved", suggested_day=day, suggested_time=time), db, unscheduled_faculty)
                    free_day_approved = main.update_guidance(free_day_request.id, main.RequestStatusUpdate(status="approved", suggested_day="Wednesday", suggested_time="13:00"), db, unscheduled_faculty)
                    self.assertEqual((free_day_approved["status"], free_day_approved["suggested_day"], free_day_approved["suggested_time"]), ("approved", "Wednesday", "13:00"))

                    no_consult_faculty = User(email=f"faculty-{uuid4()}@example.com", full_name="Faculty without consultation hours", password_hash="test", role="faculty", schedule=[
                        {"day": "Monday", "start_time": "12:00", "end_time": "14:00", "kind": "lecture", "label": "Class"},
                        {"day": "Tuesday", "off": True},
                    ])
                    db.add(no_consult_faculty)
                    db.flush()
                    no_consult_request = GuidanceRequest(requester_id=student.id, faculty_id=no_consult_faculty.id, topic="Need office hours", message="Can we meet at one?", requested_slot="Flexible · 13:00")
                    db.add(no_consult_request)
                    db.flush()
                    with self.assertRaises(HTTPException):
                        main.update_guidance(no_consult_request.id, main.RequestStatusUpdate(status="approved", suggested_day="Wednesday", suggested_time="13:00"), db, no_consult_faculty)

                    end_of_window_request = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="At closing time", message="Can we meet at eleven?", requested_slot="Flexible · 11:00")
                    db.add(end_of_window_request)
                    db.flush()
                    with self.assertRaises(HTTPException):
                        main.update_guidance(end_of_window_request.id, main.RequestStatusUpdate(status="approved", suggested_day="Monday", suggested_time="11:00"), db, faculty)

                    legacy_approved = GuidanceRequest(requester_id=student.id, faculty_id=unscheduled_faculty.id, topic="Earlier approval", message="Please confirm a meeting day.", requested_slot="Flexible · 13:00", status="approved")
                    db.add(legacy_approved)
                    db.flush()
                    with self.assertRaises(HTTPException):
                        main.update_guidance(legacy_approved.id, main.RequestStatusUpdate(status="approved"), db, unscheduled_faculty)
                    repaired_approval = main.update_guidance(legacy_approved.id, main.RequestStatusUpdate(status="approved", suggested_day="Thursday", suggested_time="13:00"), db, unscheduled_faculty)
                    self.assertEqual((repaired_approval["status"], repaired_approval["suggested_day"], repaired_approval["suggested_time"]), ("approved", "Thursday", "13:00"))
                    with self.assertRaises(HTTPException):
                        main.update_guidance(legacy_approved.id, main.RequestStatusUpdate(status="approved", suggested_day="Friday", suggested_time="13:00"), db, unscheduled_faculty)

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

                    with self.assertRaises(HTTPException):
                        main.update_guidance(request.id, main.RequestStatusUpdate(preferred_day="Monday", preferred_time="10:30"), db, student)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(request.id, main.RequestStatusUpdate(preferred_day="Tuesday", preferred_time="10:00"), db, student)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(request.id, main.RequestStatusUpdate(preferred_day="Wednesday", preferred_time="14:00"), db, student)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(request.id, main.RequestStatusUpdate(preferred_day="Monday", preferred_time="10:45"), db, student)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(request.id, main.RequestStatusUpdate(preferred_day="Thursday", preferred_time="15:45"), db, student)
                    with self.assertRaises(HTTPException):
                        main.update_guidance(request.id, main.RequestStatusUpdate(requested_slot="Wednesday at 14:00"), db, student)

                    counter = main.update_guidance(request.id, main.RequestStatusUpdate(preferred_day="Thursday", preferred_time="15:00"), db, student)
                    self.assertEqual(counter["status"], "pending")
                    self.assertEqual(counter["requested_slot"], "Thursday at 15:00")
                    self.assertEqual((counter["suggested_day"], counter["suggested_time"]), ("Monday", "10:30"))

                    main.update_guidance(request.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Monday", suggested_time="10:00"), db, faculty)
                    accepted = main.update_guidance(request.id, main.RequestStatusUpdate(status="approved"), db, student)
                    self.assertEqual(accepted["status"], "approved")

                    old_request = GuidanceRequest(requester_id=student.id, faculty_id=faculty.id, topic="Older request", message="Please review my work.", status="rescheduled")
                    db.add(old_request)
                    db.flush()
                    self.assertGreaterEqual(repair_legacy_guidance_requests(db.connection()), 1)
                    db.refresh(old_request)
                    self.assertEqual(old_request.status, "pending")
                    with self.assertRaises(HTTPException):
                        main.update_guidance(old_request.id, main.RequestStatusUpdate(status="approved"), db, student)
                    repaired = main.update_guidance(old_request.id, main.RequestStatusUpdate(status="rescheduled", suggested_day="Monday", suggested_time="10:00"), db, faculty)
                    self.assertEqual((repaired["suggested_day"], repaired["suggested_time"]), ("Monday", "10:00"))
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
