import hashlib
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from flask import Flask
from redis.exceptions import RedisError
from werkzeug.security import check_password_hash

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "routes"))

import auth


MAIL_SETTINGS = {
    "SMTP_HOST": "smtp.example.test",
    "SMTP_PORT": "465",
    "SMTP_USERNAME": "mailer",
    "SMTP_PASSWORD": "smtp-test-password",
    "SMTP_FROM": "Legal Tech <no-reply@example.test>",
    "SMTP_USE_SSL": "true",
    "FRONTEND_BASE_URL": "https://legal.example.test",
}


class PasswordResetTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.register_blueprint(auth.auth_bp)
        self.database = SimpleNamespace(
            users=Mock(),
            password_reset_tokens=Mock(),
        )
        self.redis = Mock()
        self.redis.incr.return_value = 1
        self.app.extensions["mongo_db"] = self.database
        self.app.extensions["redis_client"] = self.redis
        self.client = self.app.test_client()

    def test_request_sends_one_time_token_without_disclosing_account_existence(self):
        self.database.users.find_one.return_value = {
            "id": 42,
            "email": "person@example.test",
        }
        with patch.dict(os.environ, MAIL_SETTINGS, clear=False), \
                patch.object(auth.secrets, "token_urlsafe", return_value="s" * 43), \
                patch.object(auth, "_send_password_reset_email") as send_email:
            response = self.client.post(
                "/api/auth/password-reset/request",
                json={"email": " Person@Example.Test "},
            )

        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.get_json()["status"], "success")
        self.assertNotIn("s" * 43, response.get_data(as_text=True))
        token_record = self.database.password_reset_tokens.insert_one.call_args.args[0]
        self.assertEqual(
            token_record["token_hash"],
            hashlib.sha256(("s" * 43).encode()).hexdigest(),
        )
        self.assertEqual(token_record["user_id"], 42)
        self.assertAlmostEqual(
            (token_record["expires_at"] - token_record["created_at"]).total_seconds(),
            1800,
        )
        send_email.assert_called_once()
        settings, recipient, delivered_token = send_email.call_args.args
        self.assertEqual(settings["host"], "smtp.example.test")
        self.assertEqual(recipient, "person@example.test")
        self.assertEqual(delivered_token, "s" * 43)

    def test_unknown_account_gets_the_same_generic_request_response(self):
        self.database.users.find_one.return_value = None
        with patch.dict(os.environ, MAIL_SETTINGS, clear=False), \
                patch.object(auth, "_send_password_reset_email") as send_email:
            response = self.client.post(
                "/api/auth/password-reset/request",
                json={"email": "unknown@example.test"},
            )

        self.assertEqual(response.status_code, 202)
        self.assertIn("If the address is associated with an account", response.get_json()["message"])
        self.database.password_reset_tokens.insert_one.assert_not_called()
        send_email.assert_not_called()

    def test_request_requires_email_configuration_before_looking_up_account(self):
        with patch.dict(os.environ, {}, clear=True):
            response = self.client.post(
                "/api/auth/password-reset/request",
                json={"email": "person@example.test"},
            )

        self.assertEqual(response.status_code, 503)
        self.database.users.find_one.assert_not_called()

    def test_smtp_sender_uses_tls_and_only_places_the_raw_token_in_the_email(self):
        with patch.dict(os.environ, MAIL_SETTINGS, clear=False), \
                patch.object(auth.smtplib, "SMTP_SSL") as smtp_ssl:
            smtp_client = smtp_ssl.return_value.__enter__.return_value
            auth._send_password_reset_email(
                auth._password_reset_mail_settings(),
                "person@example.test",
                "reset-token-123",
            )

        smtp_ssl.assert_called_once()
        email = smtp_client.send_message.call_args.args[0]
        self.assertEqual(email["To"], "person@example.test")
        self.assertIn(
            "https://legal.example.test/reset-password?token=reset-token-123",
            email.get_content(),
        )

    def test_mail_delivery_failure_invalidates_the_unsent_token(self):
        self.database.users.find_one.return_value = {
            "id": 42,
            "email": "person@example.test",
        }
        with patch.dict(os.environ, MAIL_SETTINGS, clear=False), \
                patch.object(auth.secrets, "token_urlsafe", return_value="s" * 43), \
                patch.object(auth, "_send_password_reset_email", side_effect=OSError("smtp down")):
            response = self.client.post(
                "/api/auth/password-reset/request",
                json={"email": "person@example.test"},
            )

        self.assertEqual(response.status_code, 202)
        self.database.password_reset_tokens.delete_one.assert_called_once_with({
            "token_hash": hashlib.sha256(("s" * 43).encode()).hexdigest(),
        })

    def test_confirmation_hashes_and_consumes_token_then_updates_password(self):
        token = "r" * 43
        self.database.password_reset_tokens.find_one_and_update.return_value = {
            "user_id": 42,
        }
        self.database.users.update_one.return_value.matched_count = 1

        response = self.client.post(
            "/api/auth/password-reset/confirm",
            json={"token": token, "password": "new-strong-password"},
        )

        self.assertEqual(response.status_code, 200)
        token_filter, update = self.database.password_reset_tokens.find_one_and_update.call_args.args
        options = self.database.password_reset_tokens.find_one_and_update.call_args.kwargs
        self.assertEqual(
            token_filter["token_hash"],
            hashlib.sha256(token.encode()).hexdigest(),
        )
        self.assertGreater(token_filter["expires_at"]["$gt"], datetime.now(timezone.utc) - timedelta(seconds=2))
        self.assertNotIn(token, repr(token_filter))
        self.assertLessEqual(
            update["$set"]["consumed_at"],
            token_filter["expires_at"]["$gt"],
        )
        self.assertEqual(options["return_document"], auth.ReturnDocument.BEFORE)
        password_hash = self.database.users.update_one.call_args.args[1]["$set"]["password_hash"]
        self.assertTrue(check_password_hash(password_hash, "new-strong-password"))
        self.database.password_reset_tokens.delete_many.assert_called_once_with({"user_id": 42})

    def test_expired_or_reused_token_cannot_change_password(self):
        self.database.password_reset_tokens.find_one_and_update.return_value = None
        response = self.client.post(
            "/api/auth/password-reset/confirm",
            json={"token": "r" * 43, "password": "new-strong-password"},
        )

        self.assertEqual(response.status_code, 400)
        self.database.users.update_one.assert_not_called()

    def test_password_policy_and_request_rate_limit_are_enforced(self):
        response = self.client.post(
            "/api/auth/password-reset/confirm",
            json={"token": "r" * 43, "password": "short"},
        )
        self.assertEqual(response.status_code, 400)
        self.redis.incr.assert_not_called()

        self.redis.incr.return_value = auth.PASSWORD_RESET_CONFIRM_LIMIT + 1
        response = self.client.post(
            "/api/auth/password-reset/confirm",
            json={"token": "r" * 43, "password": "new-strong-password"},
        )
        self.assertEqual(response.status_code, 429)
        self.database.password_reset_tokens.find_one_and_update.assert_not_called()

    def test_rate_limit_dependency_failure_returns_service_error(self):
        self.redis.incr.side_effect = RedisError("redis unavailable")
        response = self.client.post(
            "/api/auth/password-reset/confirm",
            json={"token": "r" * 43, "password": "new-strong-password"},
        )

        self.assertEqual(response.status_code, 503)
        self.database.password_reset_tokens.find_one_and_update.assert_not_called()


if __name__ == "__main__":
    unittest.main()
