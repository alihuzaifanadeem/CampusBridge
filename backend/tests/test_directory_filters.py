"""Admin directory options persist and become usable faculty statuses."""
import unittest
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import main
from app.database import User, engine


class DirectoryFilterTests(unittest.TestCase):
    def test_admin_option_is_persisted_and_faculty_can_use_it(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    admin = User(email=f"directory-admin-{uuid4()}@example.test", full_name="Test Admin", password_hash="not-a-login", role="admin")
                    faculty = User(email=f"directory-faculty-{uuid4()}@example.test", full_name="Test Faculty", password_hash="not-a-login", role="faculty")
                    db.add_all([admin, faculty])
                    db.flush()

                    department = f"Department {uuid4().hex[:8]}"
                    main.add_directory_filter(main.DirectoryOptionCreate(category="departments", label=department), db, admin)
                    self.assertIn(department, main.get_directory_filters(db)["departments"])

                    with self.assertRaises(HTTPException) as duplicate:
                        main.add_directory_filter(main.DirectoryOptionCreate(category="departments", label=department.upper()), db, admin)
                    self.assertEqual(duplicate.exception.status_code, 409)

                    status = main.add_directory_filter(main.DirectoryOptionCreate(category="availability", label="On campus testing"), db, admin)
                    self.assertIn(status, main.get_directory_filters(db)["availability"])
                    updated = main.update_me(main.ProfileUpdate(availability=status["value"]), db, faculty)
                    self.assertEqual(updated["availability"], status["value"])

                    with self.assertRaises(HTTPException) as invalid:
                        main.update_me(main.ProfileUpdate(availability="unconfigured"), db, faculty)
                    self.assertEqual(invalid.exception.status_code, 422)
            finally:
                transaction.rollback()

    def test_builtin_and_custom_options_can_be_renamed_and_removed(self):
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    admin = User(email=f"directory-editor-{uuid4()}@example.test", full_name="Test Admin", password_hash="not-a-login", role="admin")
                    faculty = User(email=f"directory-owner-{uuid4()}@example.test", full_name="Test Faculty", password_hash="not-a-login", role="faculty", campus="North Campus", expertise=["Machine Learning"])
                    db.add_all([admin, faculty])
                    db.flush()

                    renamed_campus = f"North Campus {uuid4().hex[:8]}"
                    main.rename_directory_filter(main.DirectoryOptionRename(label=renamed_campus), "campuses", "North Campus", db, admin)
                    db.refresh(faculty)
                    self.assertEqual(faculty.campus, renamed_campus)
                    self.assertIn(renamed_campus, main.get_directory_filters(db)["campuses"])
                    self.assertNotIn("North Campus", main.get_directory_filters(db)["campuses"])

                    renamed_expertise = f"Machine Learning {uuid4().hex[:8]}"
                    main.rename_directory_filter(main.DirectoryOptionRename(label=renamed_expertise), "expertise", "Machine Learning", db, admin)
                    db.refresh(faculty)
                    self.assertIn(renamed_expertise, faculty.expertise)

                    main.rename_directory_filter(main.DirectoryOptionRename(label="Away from campus"), "availability", "away", db, admin)
                    self.assertIn({"value": "away", "label": "Away from campus"}, main.get_directory_filters(db)["availability"])

                    main.remove_directory_filter("campuses", renamed_campus, db, admin)
                    self.assertNotIn(renamed_campus, main.get_directory_filters(db)["campuses"])
                    db.refresh(faculty)
                    self.assertEqual(faculty.campus, renamed_campus)

                    custom = main.add_directory_filter(main.DirectoryOptionCreate(category="departments", label=f"Test Department {uuid4().hex[:8]}"), db, admin)
                    renamed_department = f"Renamed Department {uuid4().hex[:8]}"
                    main.rename_directory_filter(main.DirectoryOptionRename(label=renamed_department), "departments", custom["value"], db, admin)
                    self.assertIn(renamed_department, main.get_directory_filters(db)["departments"])
                    main.remove_directory_filter("departments", renamed_department, db, admin)
                    self.assertNotIn(renamed_department, main.get_directory_filters(db)["departments"])
            finally:
                transaction.rollback()


if __name__ == "__main__":
    unittest.main()
