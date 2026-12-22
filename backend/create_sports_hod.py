"""Provision the first Sports Department HOD without a built-in password."""

import secrets

from sqlalchemy import select

from app.database import SessionLocal, User
from app.security import hash_password

EMAIL = "sheraz.sports@campusbridge.edu"

with SessionLocal() as db:
    existing = db.scalar(select(User).where(User.email == EMAIL))
    if existing:
        print(f"Account already exists: {EMAIL}")
    else:
        password = secrets.token_urlsafe(27)
        db.add(User(email=EMAIL, password_hash=hash_password(password), full_name="Sheraz",
            role="sports_hod", campus="Main Campus", department="Sports Department",
            designation="Head of Department", verified=True, active=True))
        db.commit()
        print(f"Email: {EMAIL}\nPassword: {password}")
