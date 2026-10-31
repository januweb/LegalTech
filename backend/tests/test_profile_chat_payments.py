"""Unit tests for User/Advocate Profile Management, Private Direct Messaging,
and In-Chat Payments with Blockchain Verification.
"""

from datetime import datetime, timezone
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from flask import Flask, g
from werkzeug.security import generate_password_hash

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "routes"))

import auth
import case_management
import payments
from blockchain_verifier import BlockchainVerifier, get_blockchain_verifier


class ProfileManagementTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.secret_key = "test-secret"
        self.database = SimpleNamespace(
            users=Mock(),
            counters=Mock(),
        )
        self.app.extensions["mongo_db"] = self.database

    def test_get_profile(self):
        test_user = {
            "id": 10,
            "full_name": "Advocate Sharma",
            "display_name": "Senior Advocate Sharma",
            "email": "sharma@example.com",
            "phone": "+919876543210",
            "role": "customer",
            "profile_picture": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
            "notification_preferences": {
                "email_updates": True,
                "case_status_alerts": True,
                "direct_messages": True,
                "payment_notices": True,
            },
            "display_language": "fr",
        }
        self.database.users.find_one.return_value = test_user

        with self.app.test_request_context("/api/auth/profile", method="GET"):
            g.user_id = 10
            g.user_role = "customer"
            response, code = auth.get_profile.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["user"]["display_name"], "Senior Advocate Sharma")
            self.assertEqual(data["user"]["role"], "customer")
            self.assertEqual(data["user"]["display_language"], "en")

    def test_update_profile_display_name_and_prefs(self):
        updated_user = {
            "id": 10,
            "full_name": "Advocate Sharma",
            "display_name": "Sharma Legal Chamber",
            "email": "sharma@example.com",
            "phone": "+919999999999",
            "role": "customer",
            "notification_preferences": {"email_updates": False, "direct_messages": True},
            "display_language": "kn",
        }
        self.database.users.find_one_and_update.return_value = updated_user

        with self.app.test_request_context(
            "/api/auth/profile",
            method="PUT",
            json={
                "display_name": "Sharma Legal Chamber",
                "phone": "+919999999999",
                "notification_preferences": {"email_updates": False, "direct_messages": True},
                "display_language": "kn",
                "role": "admin",  # privileged field: must not be set
                "email": "hacked@example.com",  # privileged field
            },
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = auth.update_profile.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["user"]["display_name"], "Sharma Legal Chamber")
            self.assertEqual(data["user"]["display_language"], "kn")

            # Verify the update query sent to MongoDB did NOT include privileged fields
            called_args = self.database.users.find_one_and_update.call_args
            set_dict = called_args[0][1]["$set"]
            self.assertNotIn("role", set_dict)
            self.assertNotIn("email", set_dict)
            self.assertNotIn("id", set_dict)
            self.assertEqual(set_dict["display_language"], "kn")

    def test_update_profile_rejects_unsupported_display_language(self):
        with self.app.test_request_context(
            "/api/auth/profile",
            method="PUT",
            json={"display_language": "fr"},
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = auth.update_profile.__wrapped__()

        self.assertEqual(code, 400)
        self.assertIn("supported language codes", response.get_json()["message"])
        self.database.users.find_one_and_update.assert_not_called()

    def test_advocate_cannot_set_display_language(self):
        with self.app.test_request_context(
            "/api/auth/profile",
            method="PUT",
            json={"display_language": "fr"},
        ):
            g.user_id = 10
            g.user_role = "lawyer"
            response, code = auth.update_profile.__wrapped__()

        self.assertEqual(code, 403)
        self.database.users.find_one_and_update.assert_not_called()

    def test_upload_profile_picture_valid(self):
        self.database.users.find_one_and_update.return_value = {
            "id": 10,
            "full_name": "Advocate Sharma",
            "display_name": "Advocate Sharma",
            "profile_picture": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
            "role": "lawyer",
        }
        with self.app.test_request_context(
            "/api/auth/profile/picture",
            method="POST",
            json={"image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="},
        ):
            g.user_id = 10
            g.user_role = "lawyer"
            response, code = auth.upload_profile_picture.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["status"], "success")
            self.assertIn("profile_picture", data)

    def test_upload_profile_picture_invalid_format(self):
        with self.app.test_request_context(
            "/api/auth/profile/picture",
            method="POST",
            json={"image": "data:text/plain;base64,SGVsbG8="},
        ):
            g.user_id = 10
            g.user_role = "lawyer"
            response, code = auth.upload_profile_picture.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 400)
            self.assertIn("Invalid data URI format", data["message"])

    def test_delete_profile_picture(self):
        self.database.users.find_one_and_update.return_value = {
            "id": 10,
            "full_name": "Advocate Sharma",
            "display_name": "Advocate Sharma",
            "profile_picture": None,
            "role": "lawyer",
        }
        with self.app.test_request_context("/api/auth/profile/picture", method="DELETE"):
            g.user_id = 10
            g.user_role = "lawyer"
            response, code = auth.delete_profile_picture.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["message"], "Profile picture removed successfully.")

    def test_change_password_success(self):
        hashed = generate_password_hash("OldSecretPassword123")
        self.database.users.find_one.return_value = {
            "id": 10,
            "password_hash": hashed,
        }
        with self.app.test_request_context(
            "/api/auth/change-password",
            method="POST",
            json={
                "current_password": "OldSecretPassword123",
                "new_password": "NewSecretPassword456",
            },
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = auth.change_password.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["message"], "Password changed successfully.")

    def test_change_password_wrong_current(self):
        hashed = generate_password_hash("CorrectPassword123")
        self.database.users.find_one.return_value = {
            "id": 10,
            "password_hash": hashed,
        }
        with self.app.test_request_context(
            "/api/auth/change-password",
            method="POST",
            json={
                "current_password": "WrongPassword123",
                "new_password": "NewSecretPassword456",
            },
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = auth.change_password.__wrapped__()
            data = response.get_json()
            self.assertEqual(code, 400)
            self.assertIn("Current password does not match", data["message"])


class DirectMessagingTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.database = SimpleNamespace(
            complaints=Mock(),
            users=Mock(),
            case_direct_messages=Mock(),
            counters=Mock(),
        )
        self.app.extensions["mongo_db"] = self.database

    def test_messaging_blocked_before_case_acceptance(self):
        # Case has no assigned_lawyer_id
        self.database.complaints.find_one.return_value = {
            "id": 50,
            "user_id": 5,
            "assigned_lawyer_id": None,
            "title": "Pending Review Matter",
        }
        with self.app.test_request_context(
            "/api/complaints/50/direct-messages",
            method="GET",
        ):
            g.user_id = 5
            g.user_role = "customer"
            response, code = case_management.get_case_direct_messages.__wrapped__(50)
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("Direct messaging is only available after an advocate accepts", data["message"])

    def test_messaging_blocked_for_unrelated_user(self):
        # Case is assigned to lawyer 20, but lawyer 99 is calling
        self.database.complaints.find_one.return_value = {
            "id": 50,
            "user_id": 5,
            "assigned_lawyer_id": 20,
            "title": "Property Dispute",
        }
        with self.app.test_request_context(
            "/api/complaints/50/direct-messages",
            method="GET",
        ):
            g.user_id = 99
            g.user_role = "lawyer"
            response, code = case_management.get_case_direct_messages.__wrapped__(50)
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("not assigned to your legal practice", data["message"])

    def test_client_and_advocate_get_direct_messages_and_post(self):
        complaint = {
            "id": 50,
            "user_id": 5,
            "assigned_lawyer_id": 20,
            "title": "Consumer Claim",
        }
        self.database.complaints.find_one.return_value = complaint

        client_user = {"id": 5, "display_name": "Client John", "profile_picture": None}
        advocate_user = {"id": 20, "display_name": "Advocate Priya", "profile_picture": "data:image/png;base64,xyz"}

        def find_one_user(q):
            if q.get("id") == 5:
                return client_user
            if q.get("id") == 20:
                return advocate_user
            return None

        self.database.users.find_one.side_effect = find_one_user
        self.database.case_direct_messages.find.return_value.sort.return_value = [
            {
                "id": 1,
                "complaint_id": 50,
                "sender_id": 5,
                "sender_name": "Client John",
                "message": "Hello Advocate Priya",
                "created_at": datetime.now(timezone.utc),
            }
        ]

        with self.app.test_request_context(
            "/api/complaints/50/direct-messages",
            method="GET",
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = case_management.get_case_direct_messages.__wrapped__(50)
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["client"]["display_name"], "Client John")
            self.assertEqual(data["advocate"]["display_name"], "Advocate Priya")
            self.assertEqual(len(data["messages"]), 1)

        # Test POST direct message
        self.database.counters.find_one_and_update.return_value = {"sequence": 2}
        with self.app.test_request_context(
            "/api/complaints/50/direct-messages",
            method="POST",
            json={"message": "I reviewed the court notice."},
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = case_management.post_case_direct_message.__wrapped__(50)
            data = response.get_json()
            self.assertEqual(code, 201)
            self.assertEqual(data["direct_message"]["message"], "I reviewed the court notice.")
            self.assertEqual(data["direct_message"]["sender_name"], "Advocate Priya")


class InChatPaymentsAndBlockchainTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.database = SimpleNamespace(
            complaints=Mock(),
            payments=Mock(),
            case_direct_messages=Mock(),
            counters=Mock(),
        )
        self.app.extensions["mongo_db"] = self.database

    def test_initiate_payment_customer_only(self):
        # Advocate should NOT be able to initiate payment
        with self.app.test_request_context(
            "/api/complaints/50/payments/initiate",
            method="POST",
            json={"amount": 2500, "purpose": "Filing Fee"},
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = payments.initiate_payment.__wrapped__(50)
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("Only clients can initiate matter payments", data["message"])

    def test_initiate_payment_success(self):
        complaint = {
            "id": 50,
            "user_id": 5,
            "assigned_lawyer_id": 20,
            "title": "Contract Enforcement",
        }
        self.database.complaints.find_one.return_value = complaint
        self.database.counters.find_one_and_update.return_value = {"sequence": 1}

        with self.app.test_request_context(
            "/api/complaints/50/payments/initiate",
            method="POST",
            json={"amount": 5000, "currency": "INR", "purpose": "Chamber Consultation Retainer"},
        ):
            g.user_id = 5
            g.user_role = "customer"
            response, code = payments.initiate_payment.__wrapped__(50)
            data = response.get_json()
            self.assertEqual(code, 201)
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["payment"]["amount"], 5000.0)
            self.assertEqual(data["payment"]["status"], "pending")
            self.assertTrue(data["payment"]["blockchain"]["audit_hash"])

    def test_verify_payment_invalid_tx_hash(self):
        complaint = {"id": 50, "user_id": 5, "assigned_lawyer_id": 20}
        self.database.complaints.find_one.return_value = complaint
        self.database.payments.find_one.return_value = {
            "payment_reference": "PAY-2026-TEST01",
            "complaint_id": 50,
            "payer_id": 5,
            "status": "pending",
        }

        with self.app.test_request_context(
            "/api/complaints/50/payments/PAY-2026-TEST01/verify",
            method="POST",
            json={"tx_hash": "not-a-valid-hex-hash"},
        ):
            g.user_id = 5
            g.user_role = "customer"
            response, code = payments.verify_payment.__wrapped__(50, "PAY-2026-TEST01")
            data = response.get_json()
            self.assertEqual(code, 400)
            self.assertIn("Invalid transaction hash format", data["message"])

    def test_verify_payment_replay_attack_rejected(self):
        complaint = {"id": 50, "user_id": 5, "assigned_lawyer_id": 20}
        self.database.complaints.find_one.return_value = complaint
        self.database.payments.find_one.side_effect = [
            # First call finds the current payment
            {
                "payment_reference": "PAY-2026-ATTACK",
                "complaint_id": 50,
                "payer_id": 5,
                "status": "pending",
            },
            # Second call (check_replay_attack) finds an existing redeemed payment with same tx_hash
            {
                "payment_reference": "PAY-2026-ORIGINAL",
                "created_at": datetime.now(timezone.utc),
            },
        ]

        tx_hash = "0x" + "a" * 64
        with self.app.test_request_context(
            "/api/complaints/50/payments/PAY-2026-ATTACK/verify",
            method="POST",
            json={"tx_hash": tx_hash},
        ):
            g.user_id = 5
            g.user_role = "customer"
            response, code = payments.verify_payment.__wrapped__(50, "PAY-2026-ATTACK")
            data = response.get_json()
            self.assertEqual(code, 409)
            self.assertIn("already been redeemed", data["message"])

    def test_verify_payment_success_and_idempotency(self):
        complaint = {"id": 50, "user_id": 5, "assigned_lawyer_id": 20}
        self.database.complaints.find_one.return_value = complaint

        tx_hash = "0x" + "b" * 64
        # First test: successful verification from pending
        self.database.payments.find_one.side_effect = [
            # payment record
            {
                "payment_reference": "PAY-2026-SUCCESS",
                "complaint_id": 50,
                "payer_id": 5,
                "status": "pending",
            },
            # replay attack check -> None (no replay)
            None,
        ]
        self.database.payments.find_one_and_update.return_value = {
            "payment_reference": "PAY-2026-SUCCESS",
            "complaint_id": 50,
            "payer_id": 5,
            "recipient_id": 20,
            "amount": 3500.0,
            "currency": "INR",
            "purpose": "Retainer",
            "status": "successful",
            "blockchain": {
                "tx_hash": tx_hash,
                "verified": True,
            },
        }
        self.database.counters.find_one_and_update.return_value = {"sequence": 10}

        with self.app.test_request_context(
            "/api/complaints/50/payments/PAY-2026-SUCCESS/verify",
            method="POST",
            json={"tx_hash": tx_hash},
        ):
            g.user_id = 5
            g.user_role = "customer"
            response, code = payments.verify_payment.__wrapped__(50, "PAY-2026-SUCCESS")
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["payment"]["status"], "successful")

        # Second test: idempotent response for already verified payment
        self.database.payments.find_one.side_effect = None
        self.database.payments.find_one.return_value = {
            "payment_reference": "PAY-2026-SUCCESS",
            "complaint_id": 50,
            "payer_id": 5,
            "status": "successful",
            "blockchain": {"tx_hash": tx_hash, "verified": True},
        }
        with self.app.test_request_context(
            "/api/complaints/50/payments/PAY-2026-SUCCESS/verify",
            method="POST",
            json={"tx_hash": tx_hash},
        ):
            g.user_id = 5
            g.user_role = "customer"
            response, code = payments.verify_payment.__wrapped__(50, "PAY-2026-SUCCESS")
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertIn("already verified", data["message"])

    def test_blockchain_verifier_audit_hash(self):
        verifier = BlockchainVerifier()
        audit_hash = verifier.compute_audit_hash(
            payment_reference="PAY-TEST-001",
            amount=1500.0,
            currency="INR",
            complaint_id=1,
            payer_id=2,
            recipient_id=3,
            timestamp=datetime(2026, 10, 26, 12, 0, 0, tzinfo=timezone.utc),
        )
        self.assertIsInstance(audit_hash, str)
        self.assertEqual(len(audit_hash), 64)  # 64 hex characters for SHA-256


if __name__ == "__main__":
    unittest.main()
