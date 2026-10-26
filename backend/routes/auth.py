import os
import re
import jwt

from datetime import datetime, timezone, timedelta

from flask import Blueprint, current_app, jsonify, request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
from werkzeug.security import check_password_hash, generate_password_hash

auth_bp = Blueprint("auth", __name__)

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PUBLIC_USER_FIELDS = (
    "id",
    "full_name",
    "email",
    "phone",
    "role",
    "created_at",
)


def _public_user(user):
    return {
        field: user.get(field)
        for field in PUBLIC_USER_FIELDS
    }


def _registration_data(data):
    if not isinstance(data, dict):
        return None, "Send registration details as JSON."

    full_name = data.get("full_name")
    email = data.get("email")
    password = data.get("password")
    phone = data.get("phone")

    if not isinstance(full_name, str) or not full_name.strip():
        return None, "A non-empty full_name is required."

    full_name = full_name.strip()

    if len(full_name) > 150:
        return None, "full_name must not exceed 150 characters."

    if not isinstance(email, str):
        return None, "A valid email address is required."

    email = email.strip().lower()

    if len(email) > 255 or not EMAIL_PATTERN.fullmatch(email):
        return None, "A valid email address is required."

    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        return None, "Password must be between 8 and 128 characters."

    if phone is not None:
        if not isinstance(phone, str):
            return None, "phone must be a string."

        phone = phone.strip() or None

        if phone is not None and len(phone) > 30:
            return None, "phone must not exceed 30 characters."

    return {
        "full_name": full_name,
        "email": email,
        "password": password,
        "phone": phone,
    }, None


@auth_bp.post("/api/auth/register/customer")
def register_customer():
    return _register_user("customer")


@auth_bp.post("/api/auth/register/lawyer")
def register_lawyer():
    return _register_user("lawyer")


def _register_user(role):
    data, error = _registration_data(
        request.get_json(silent=True)
    )

    if error:
        return jsonify({
            "status": "error",
            "message": error,
        }), 400

    database = current_app.extensions["mongo_db"]

    try:
        if database.users.find_one(
            {"email": data["email"]},
            {"_id": 1},
        ):
            return jsonify({
                "status": "error",
                "message": "An account with this email already exists.",
            }), 409

        counter = database.counters.find_one_and_update(
            {"_id": "users"},
            {"$inc": {"sequence": 1}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )

        user = {
            "id": counter["sequence"],
            "full_name": data["full_name"],
            "email": data["email"],
            "password_hash": generate_password_hash(
                data["password"]
            ),
            "phone": data["phone"],
            "role": role,
            "created_at": datetime.now(timezone.utc),
        }

        database.users.insert_one(user)

        return jsonify({
            "status": "success",
            "message": "Registration successful.",
            "user": _public_user(user),
        }), 201

    except DuplicateKeyError:
        return jsonify({
            "status": "error",
            "message": "An account with this email already exists.",
        }), 409

    except PyMongoError:
        current_app.logger.exception(
            "Could not register user."
        )

        return jsonify({
            "status": "error",
            "message": "Could not complete registration.",
        }), 500


@auth_bp.post("/api/auth/login")
def login():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Send login details as JSON.",
        }), 400

    email = data.get("email")
    password = data.get("password")

    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify({
            "status": "error",
            "message": "Email and password are required.",
        }), 400

    email = email.strip().lower()

    if len(email) > 255 or not EMAIL_PATTERN.fullmatch(email):
        return jsonify({
            "status": "error",
            "message": "Invalid email or password.",
        }), 401

    try:
        database = current_app.extensions["mongo_db"]

        user = database.users.find_one(
            {"email": email},
            {"_id": False},
        )

        password_hash = user.get("password_hash") if user else None

        if not isinstance(password_hash, str) or not check_password_hash(
            password_hash,
            password,
        ):
            return jsonify({
                "status": "error",
                "message": "Invalid email or password.",
            }), 401

        secret = os.environ.get("JWT_SECRET")

        if not secret:
            current_app.logger.error(
                "JWT_SECRET is not configured."
            )

            return jsonify({
                "status": "error",
                "message": "Authentication is not configured.",
            }), 500

        now = datetime.now(timezone.utc)

        token = jwt.encode(
            {
                "sub": str(user["id"]),
                "role": user["role"],
                "iat": now,
                "exp": now + timedelta(hours=2),
            },
            secret,
            algorithm="HS256",
        )

        return jsonify({
            "status": "success",
            "message": "Login successful.",
            "access_token": token,
            "token_type": "Bearer",
            "user": _public_user(user),
        }), 200

    except PyMongoError:
        current_app.logger.exception(
            "Could not process login."
        )

        return jsonify({
            "status": "error",
            "message": "Could not process login.",
        }), 500

