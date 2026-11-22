import base64
import hashlib
import os
import re
import secrets
import smtplib
import ssl
import jwt

from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from email.utils import parseaddr
from urllib.parse import urlencode, urljoin, urlparse

from flask import Blueprint, current_app, g, jsonify, request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
from redis.exceptions import RedisError
from werkzeug.security import check_password_hash, generate_password_hash

try:
    from middleware.auth import token_required
except ImportError:
    from backend.middleware.auth import token_required

auth_bp = Blueprint("auth", __name__)

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DISPLAY_LANGUAGE_CODES = frozenset({
    "en",
    "hi",
    "kn",
    "te",
    "ta",
})
PUBLIC_USER_FIELDS = (
    "id",
    "full_name",
    "display_name",
    "email",
    "phone",
    "role",
    "profile_picture",
    "notification_preferences",
    "display_language",
    "created_at",
)

DEFAULT_NOTIFICATION_PREFERENCES = {
    "email_updates": True,
    "case_status_alerts": True,
    "direct_messages": True,
    "payment_notices": True,
}


def _public_user(user):
    if not user:
        return None
    data = {
        field: user.get(field)
        for field in PUBLIC_USER_FIELDS
    }
    if not data.get("display_name"):
        data["display_name"] = user.get("full_name") or "User"
    if data.get("notification_preferences") is None:
        data["notification_preferences"] = dict(DEFAULT_NOTIFICATION_PREFERENCES)
    data["display_language"] = (
        data.get("display_language")
        if user.get("role") == "customer"
        and data.get("display_language") in DISPLAY_LANGUAGE_CODES
        else "en"
    )
    return data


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
            "display_language": "en",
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


PASSWORD_RESET_TTL = timedelta(minutes=30)
PASSWORD_RESET_REQUEST_LIMIT = 5
PASSWORD_RESET_CONFIRM_LIMIT = 10
PASSWORD_RESET_RATE_WINDOW_SECONDS = 3600


def _password_reset_mail_settings():
    host = os.environ.get("SMTP_HOST", "").strip()
    sender = os.environ.get("SMTP_FROM", "").strip()
    frontend_base_url = os.environ.get("FRONTEND_BASE_URL", "").strip()
    username = os.environ.get("SMTP_USERNAME", "").strip()
    password = os.environ.get("SMTP_PASSWORD", "")
    if not host or not sender or not frontend_base_url or bool(username) != bool(password):
        return None

    parsed_sender = parseaddr(sender)[1]
    parsed_url = urlparse(frontend_base_url)
    if (
        not parsed_sender
        or "\r" in sender
        or "\n" in sender
        or parsed_url.scheme not in {"http", "https"}
        or not parsed_url.netloc
        or (
            parsed_url.scheme != "https"
            and parsed_url.hostname not in {"localhost", "127.0.0.1", "::1"}
        )
    ):
        return None

    try:
        port = int(os.environ.get("SMTP_PORT", "465"))
    except ValueError:
        return None
    if not 1 <= port <= 65535:
        return None

    return {
        "host": host,
        "port": port,
        "sender": sender,
        "username": username,
        "password": password,
        "frontend_base_url": frontend_base_url.rstrip("/") + "/",
        "use_ssl": os.environ.get("SMTP_USE_SSL", "true").strip().lower() in {
            "1", "true", "yes", "on"
        },
    }


def _password_reset_rate_limited(action, limit):
    client = current_app.extensions.get("redis_client")
    if client is None:
        current_app.logger.error("Redis is not configured for password-reset rate limiting.")
        return None

    remote_address = request.remote_addr or "unknown"
    address_hash = hashlib.sha256(remote_address.encode("utf-8")).hexdigest()
    key = f"auth:password-reset:{action}:{address_hash}"
    try:
        count = client.incr(key)
        if count == 1:
            client.expire(key, PASSWORD_RESET_RATE_WINDOW_SECONDS)
        return count > limit
    except RedisError:
        current_app.logger.exception("Password-reset rate limiting is unavailable.")
        return None


def _send_password_reset_email(settings, recipient, token):
    reset_path = "reset-password?" + urlencode({"token": token})
    reset_url = urljoin(settings["frontend_base_url"], reset_path)
    message = EmailMessage()
    message["Subject"] = "Reset your Legal Tech password"
    message["From"] = settings["sender"]
    message["To"] = recipient
    message.set_content(
        "We received a request to reset the password for your Legal Tech account.\n\n"
        f"Use this secure link within 30 minutes:\n{reset_url}\n\n"
        "This link can be used once. If you did not request a reset, you can ignore this email."
    )

    timeout = 10
    if settings["use_ssl"]:
        with smtplib.SMTP_SSL(
            settings["host"],
            settings["port"],
            timeout=timeout,
            context=ssl.create_default_context(),
        ) as client:
            if settings["username"]:
                client.login(settings["username"], settings["password"])
            client.send_message(message)
        return

    with smtplib.SMTP(settings["host"], settings["port"], timeout=timeout) as client:
        client.ehlo()
        client.starttls(context=ssl.create_default_context())
        client.ehlo()
        if settings["username"]:
            client.login(settings["username"], settings["password"])
        client.send_message(message)


@auth_bp.post("/api/auth/password-reset/request")
def request_password_reset():
    data = request.get_json(silent=True)
    email = data.get("email") if isinstance(data, dict) else None
    if not isinstance(email, str):
        return jsonify({"status": "error", "message": "Enter a valid email address."}), 400
    email = email.strip().lower()
    if len(email) > 255 or not EMAIL_PATTERN.fullmatch(email):
        return jsonify({"status": "error", "message": "Enter a valid email address."}), 400

    settings = _password_reset_mail_settings()
    if not settings:
        current_app.logger.error("Password-reset email is unavailable because SMTP is not configured.")
        return jsonify({
            "status": "error",
            "message": "Password reset is temporarily unavailable. Please try again later.",
        }), 503

    rate_limited = _password_reset_rate_limited("request", PASSWORD_RESET_REQUEST_LIMIT)
    if rate_limited is None:
        return jsonify({
            "status": "error",
            "message": "Password reset is temporarily unavailable. Please try again later.",
        }), 503
    if rate_limited:
        return jsonify({
            "status": "error",
            "message": "Too many reset requests. Please try again later.",
        }), 429

    database = current_app.extensions["mongo_db"]
    try:
        user = database.users.find_one({"email": email}, {"id": 1, "email": 1})
        if user:
            token = secrets.token_urlsafe(32)
            token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
            now = datetime.now(timezone.utc)
            token_record = {
                "user_id": user["id"],
                "token_hash": token_hash,
                "created_at": now,
                "expires_at": now + PASSWORD_RESET_TTL,
            }
            database.password_reset_tokens.insert_one(token_record)
            try:
                _send_password_reset_email(settings, user["email"], token)
            except (OSError, smtplib.SMTPException, ValueError):
                current_app.logger.exception("Could not deliver a password-reset email.")
                database.password_reset_tokens.delete_one({"token_hash": token_hash})
            else:
                database.password_reset_tokens.delete_many({
                    "user_id": user["id"],
                    "token_hash": {"$ne": token_hash},
                })

        return jsonify({
            "status": "success",
            "message": (
                "If the address is associated with an account and email delivery succeeds, "
                "password-reset instructions will arrive shortly."
            ),
        }), 202
    except PyMongoError:
        current_app.logger.exception("Could not process a password-reset request.")
        return jsonify({
            "status": "error",
            "message": "Password reset is temporarily unavailable. Please try again later.",
        }), 503


@auth_bp.post("/api/auth/password-reset/confirm")
def confirm_password_reset():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"status": "error", "message": "Provide a valid reset request."}), 400

    token = data.get("token")
    new_password = data.get("password")
    if not isinstance(token, str) or not 32 <= len(token) <= 128:
        return jsonify({
            "status": "error",
            "message": "This reset link is invalid or has expired. Request a new one.",
        }), 400
    if not isinstance(new_password, str) or not 8 <= len(new_password) <= 128:
        return jsonify({
            "status": "error",
            "message": "Password must be between 8 and 128 characters.",
        }), 400

    rate_limited = _password_reset_rate_limited("confirm", PASSWORD_RESET_CONFIRM_LIMIT)
    if rate_limited is None:
        return jsonify({
            "status": "error",
            "message": "Password reset is temporarily unavailable. Please request a new link later.",
        }), 503
    if rate_limited:
        return jsonify({
            "status": "error",
            "message": "Too many reset attempts. Please try again later.",
        }), 429

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)
    database = current_app.extensions["mongo_db"]
    try:
        reset_record = database.password_reset_tokens.find_one_and_update(
            {
                "token_hash": token_hash,
                "expires_at": {"$gt": now},
                "consumed_at": {"$exists": False},
            },
            {"$set": {"consumed_at": now}},
            return_document=ReturnDocument.BEFORE,
        )
        if not reset_record:
            return jsonify({
                "status": "error",
                "message": "This reset link is invalid or has expired. Request a new one.",
            }), 400

        result = database.users.update_one(
            {"id": reset_record["user_id"]},
            {"$set": {"password_hash": generate_password_hash(new_password)}},
        )
        if result.matched_count != 1:
            return jsonify({
                "status": "error",
                "message": "This reset link is invalid or has expired. Request a new one.",
            }), 400

        database.password_reset_tokens.delete_many({"user_id": reset_record["user_id"]})
        return jsonify({
            "status": "success",
            "message": "Your password has been reset. You can now sign in.",
        }), 200
    except PyMongoError:
        current_app.logger.exception("Could not complete a password-reset request.")
        return jsonify({
            "status": "error",
            "message": "Password reset is temporarily unavailable. Please request a new link.",
        }), 503


MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _extract_image_payload():
    """Extract and validate image from multipart upload or base64 JSON payload."""
    if "file" in request.files or "image" in request.files:
        uploaded = request.files.get("file") or request.files.get("image")
        if not uploaded or not uploaded.filename:
            return None, "No image file provided."
        mimetype = uploaded.mimetype.lower() if uploaded.mimetype else ""
        ext = os.path.splitext(uploaded.filename)[1].lower()
        if mimetype not in ALLOWED_MIME_TYPES and ext not in (".jpg", ".jpeg", ".png", ".webp"):
            return None, "Invalid image format. Allowed formats: JPG, PNG, WEBP."
        content = uploaded.read()
        if len(content) > MAX_IMAGE_BYTES:
            return None, "Image exceeds maximum allowed size of 5 MB."
        if not mimetype or mimetype not in ALLOWED_MIME_TYPES:
            mimetype = "image/png" if ext == ".png" else ("image/webp" if ext == ".webp" else "image/jpeg")
        encoded = base64.b64encode(content).decode("ascii")
        return f"data:{mimetype};base64,{encoded}", None

    data = request.get_json(silent=True) or {}
    image_uri = data.get("image") or data.get("profile_picture") or data.get("image_base64")
    if not isinstance(image_uri, str) or not image_uri.strip():
        return None, "Provide a valid image file or base64 data URI."

    image_uri = image_uri.strip()
    if image_uri.startswith("data:"):
        match = re.match(r"^data:(image\/(jpeg|png|webp|jpg));base64,(.+)$", image_uri, re.IGNORECASE)
        if not match:
            return None, "Invalid data URI format. Allowed formats: JPG, PNG, WEBP."
        raw_b64 = match.group(3)
        try:
            decoded = base64.b64decode(raw_b64, validate=True)
            if len(decoded) > MAX_IMAGE_BYTES:
                return None, "Image exceeds maximum allowed size of 5 MB."
        except Exception:
            return None, "Invalid base64 encoding."
        return image_uri, None

    return None, "Image must be provided as a file or data:image/(png|jpeg|webp);base64 URI."


@auth_bp.get("/api/auth/profile")
@token_required
def get_profile():
    database = current_app.extensions["mongo_db"]
    try:
        user = database.users.find_one({"id": g.user_id})
        if not user:
            return jsonify({"status": "error", "message": "User not found."}), 404
        return jsonify({
            "status": "success",
            "user": _public_user(user),
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to fetch profile for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not fetch profile."}), 500


@auth_bp.put("/api/auth/profile")
@token_required
def update_profile():
    database = current_app.extensions["mongo_db"]
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"status": "error", "message": "Send profile details as JSON."}), 400

    update_fields = {}
    if "display_language" in data:
        if g.user_role != "customer":
            return jsonify({
                "status": "error",
                "message": "Display language preferences are available only in the User Portal.",
            }), 403
        value = data.get("display_language")
        if not isinstance(value, str) or value not in DISPLAY_LANGUAGE_CODES:
            return jsonify({
                "status": "error",
                "message": "Display language must be one of the supported language codes.",
            }), 400
        update_fields["display_language"] = value

    if "display_name" in data:
        val = data.get("display_name")
        if not isinstance(val, str) or not val.strip():
            return jsonify({"status": "error", "message": "Display name cannot be empty."}), 400
        val = val.strip()
        if len(val) > 100:
            return jsonify({"status": "error", "message": "Display name must be 100 characters or fewer."}), 400
        update_fields["display_name"] = val

    if "phone" in data:
        val = data.get("phone")
        if val is not None and not isinstance(val, str):
            return jsonify({"status": "error", "message": "Phone must be a string."}), 400
        val = val.strip() if isinstance(val, str) else None
        if val and len(val) > 30:
            return jsonify({"status": "error", "message": "Phone must not exceed 30 characters."}), 400
        update_fields["phone"] = val

    if "notification_preferences" in data:
        val = data.get("notification_preferences")
        if not isinstance(val, dict):
            return jsonify({"status": "error", "message": "Notification preferences must be an object."}), 400
        prefs = {}
        for k in ("email_updates", "case_status_alerts", "direct_messages", "payment_notices"):
            if k in val:
                prefs[k] = bool(val[k])
            else:
                prefs[k] = DEFAULT_NOTIFICATION_PREFERENCES.get(k, True)
        update_fields["notification_preferences"] = prefs

    if not update_fields:
        return jsonify({"status": "error", "message": "No valid profile fields provided for update."}), 400

    try:
        updated_user = database.users.find_one_and_update(
            {"id": g.user_id},
            {"$set": update_fields},
            return_document=ReturnDocument.AFTER,
        )
        if not updated_user:
            return jsonify({"status": "error", "message": "User not found."}), 404

        return jsonify({
            "status": "success",
            "message": "Profile updated successfully.",
            "user": _public_user(updated_user),
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to update profile for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not update profile."}), 500


@auth_bp.post("/api/auth/profile/picture")
@token_required
def upload_profile_picture():
    data_uri, error = _extract_image_payload()
    if error:
        return jsonify({"status": "error", "message": error}), 400

    database = current_app.extensions["mongo_db"]
    try:
        updated_user = database.users.find_one_and_update(
            {"id": g.user_id},
            {"$set": {"profile_picture": data_uri}},
            return_document=ReturnDocument.AFTER,
        )
        if not updated_user:
            return jsonify({"status": "error", "message": "User not found."}), 404

        return jsonify({
            "status": "success",
            "message": "Profile picture updated successfully.",
            "profile_picture": data_uri,
            "user": _public_user(updated_user),
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to save profile picture for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not save profile picture."}), 500


@auth_bp.delete("/api/auth/profile/picture")
@token_required
def delete_profile_picture():
    database = current_app.extensions["mongo_db"]
    try:
        updated_user = database.users.find_one_and_update(
            {"id": g.user_id},
            {"$unset": {"profile_picture": ""}},
            return_document=ReturnDocument.AFTER,
        )
        if not updated_user:
            return jsonify({"status": "error", "message": "User not found."}), 404

        return jsonify({
            "status": "success",
            "message": "Profile picture removed successfully.",
            "user": _public_user(updated_user),
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to remove profile picture for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not remove profile picture."}), 500


@auth_bp.post("/api/auth/change-password")
@token_required
def change_password():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"status": "error", "message": "Send password details as JSON."}), 400

    current_pwd = data.get("current_password")
    new_pwd = data.get("new_password")

    if not isinstance(current_pwd, str) or not current_pwd:
        return jsonify({"status": "error", "message": "Current password is required."}), 400

    if not isinstance(new_pwd, str) or not 8 <= len(new_pwd) <= 128:
        return jsonify({"status": "error", "message": "New password must be between 8 and 128 characters."}), 400

    if current_pwd == new_pwd:
        return jsonify({"status": "error", "message": "New password must be different from current password."}), 400

    database = current_app.extensions["mongo_db"]
    try:
        user = database.users.find_one({"id": g.user_id})
        if not user:
            return jsonify({"status": "error", "message": "User not found."}), 404

        stored_hash = user.get("password_hash")
        if not stored_hash or not check_password_hash(stored_hash, current_pwd):
            return jsonify({"status": "error", "message": "Current password does not match our records."}), 400

        new_hash = generate_password_hash(new_pwd)
        database.users.update_one({"id": g.user_id}, {"$set": {"password_hash": new_hash}})

        return jsonify({
            "status": "success",
            "message": "Password changed successfully.",
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to change password for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not change password."}), 500


@auth_bp.get("/api/users/<int:user_id>/public-profile")
@token_required
def get_public_profile(user_id: int):
    database = current_app.extensions["mongo_db"]
    try:
        user = database.users.find_one({"id": user_id})
        if not user:
            return jsonify({"status": "error", "message": "User not found."}), 404
        return jsonify({
            "status": "success",
            "user": {
                "id": user["id"],
                "display_name": user.get("display_name") or user.get("full_name") or "User",
                "role": user.get("role"),
                "profile_picture": user.get("profile_picture"),
            },
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to fetch public profile for %s", user_id)
        return jsonify({"status": "error", "message": "Could not fetch public profile."}), 500
