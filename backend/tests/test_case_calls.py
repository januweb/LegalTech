"""Unit tests for WebRTC Audio/Video Calling, Signaling, and TURN Configuration.
"""

from datetime import datetime, timezone
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from bson import ObjectId

from flask import Flask, g

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "routes"))

import case_management


class CaseCallingAndSignalingTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.secret_key = "test-secret"
        self.database = SimpleNamespace(
            complaints=Mock(),
            case_calls=Mock(),
            case_call_signals=Mock(),
            counters=Mock(),
        )
        self.app.extensions["mongo_db"] = self.database

    def test_calling_blocked_before_case_acceptance(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": None,
            "title": "Pending Intake",
        }
        with self.app.test_request_context(
            "/api/complaints/100/calls",
            method="POST",
            json={"media_type": "audio"},
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = case_management.case_calls.__wrapped__(100)
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("only available after an advocate accepts", data["message"])

    def test_calling_blocked_for_unrelated_user(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
            "title": "Civil Dispute",
        }
        with self.app.test_request_context(
            "/api/complaints/100/calls",
            method="POST",
            json={"media_type": "video"},
        ):
            g.user_id = 99
            g.user_role = "customer"
            response, code = case_management.case_calls.__wrapped__(100)
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("do not have permission", data["message"])

    def test_calling_blocked_for_unrelated_advocate(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
            "title": "Civil Dispute",
        }
        with self.app.test_request_context(
            "/api/complaints/100/calls",
            method="POST",
            json={"media_type": "video"},
        ):
            g.user_id = 99
            g.user_role = "lawyer"
            response, code = case_management.case_calls.__wrapped__(100)
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("not assigned to your legal practice", data["message"])

    def test_initiate_audio_call_by_client(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
            "title": "Consumer Claim",
        }
        self.database.case_calls.find_one.return_value = None  # No existing active call

        with self.app.test_request_context(
            "/api/complaints/100/calls",
            method="POST",
            json={"media_type": "audio"},
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = case_management.case_calls.__wrapped__(100)
            data = response.get_json()
            self.assertEqual(code, 201)
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["call"]["media_type"], "audio")
            self.assertEqual(data["call"]["status"], "ringing")
            self.assertEqual(data["call"]["caller_id"], 10)
            self.assertEqual(data["call"]["recipient_id"], 20)
            self.assertIn("ice_servers", data)
            self.database.case_calls.insert_one.assert_called_once()

    def test_initiate_video_call_by_advocate(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
            "title": "Consumer Claim",
        }
        self.database.case_calls.find_one.return_value = None

        with self.app.test_request_context(
            "/api/complaints/100/calls",
            method="POST",
            json={"media_type": "video"},
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = case_management.case_calls.__wrapped__(100)
            data = response.get_json()
            self.assertEqual(code, 201)
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["call"]["media_type"], "video")
            self.assertEqual(data["call"]["status"], "ringing")
            self.assertEqual(data["call"]["caller_id"], 20)
            self.assertEqual(data["call"]["recipient_id"], 10)

    def test_initiate_call_conflict_when_already_active(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "existing-call-1",
            "status": "ringing",
        }

        with self.app.test_request_context(
            "/api/complaints/100/calls",
            method="POST",
            json={"media_type": "audio"},
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = case_management.case_calls.__wrapped__(100)
            data = response.get_json()
            self.assertEqual(code, 409)
            self.assertIn("already active or ringing", data["message"])

    def test_call_action_accept_by_recipient(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "media_type": "audio",
            "status": "ringing",
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }
        self.database.case_calls.find_one_and_update.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "media_type": "audio",
            "status": "accepted",
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }

        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/action",
            method="POST",
            json={"action": "accept"},
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = case_management.case_call_action.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["call"]["status"], "accepted")

    def test_caller_cannot_accept_own_call(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "status": "ringing",
        }

        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/action",
            method="POST",
            json={"action": "accept"},
        ):
            g.user_id = 10  # caller trying to accept
            g.user_role = "customer"
            response, code = case_management.case_call_action.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 403)
            self.assertIn("Only the invited participant can accept", data["message"])

    def test_call_action_reject_by_recipient(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "media_type": "video",
            "status": "ringing",
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }
        self.database.case_calls.find_one_and_update.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "media_type": "video",
            "status": "rejected",
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }

        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/action",
            method="POST",
            json={"action": "reject"},
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = case_management.case_call_action.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["call"]["status"], "rejected")

    def test_call_action_end(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "media_type": "audio",
            "status": "accepted",
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }
        self.database.case_calls.find_one_and_update.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "media_type": "audio",
            "status": "ended",
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }

        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/action",
            method="POST",
            json={"action": "end"},
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = case_management.case_call_action.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(data["call"]["status"], "ended")

    def test_webrtc_signaling_requires_accepted_call(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "status": "ringing",  # not accepted yet
        }

        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/signals",
            method="POST",
            json={
                "type": "offer",
                "payload": {"type": "offer", "sdp": "v=0\r\no=mock..."},
            },
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = case_management.case_call_signals.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 409)
            self.assertIn("only after the call is accepted", data["message"])

    def test_webrtc_signaling_exchange_and_retrieval(self):
        self.database.complaints.find_one.return_value = {
            "id": 100,
            "user_id": 10,
            "assigned_lawyer_id": 20,
        }
        self.database.case_calls.find_one.return_value = {
            "id": "call-123",
            "complaint_id": 100,
            "caller_id": 10,
            "recipient_id": 20,
            "status": "accepted",
        }
        mock_signal_id = ObjectId("507f1f77bcf86cd799439011")
        self.database.case_call_signals.insert_one.return_value = SimpleNamespace(
            inserted_id=mock_signal_id
        )

        # POST offer signal from caller 10 to recipient 20
        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/signals",
            method="POST",
            json={
                "type": "offer",
                "payload": {"type": "offer", "sdp": "v=0\r\no=- 123 2 IN IP4 127.0.0.1"},
            },
        ):
            g.user_id = 10
            g.user_role = "customer"
            response, code = case_management.case_call_signals.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 201)
            self.assertEqual(data["signal_id"], str(mock_signal_id))

        # GET signals by recipient 20
        self.database.case_call_signals.find.return_value.sort.return_value.limit.return_value = [
            {
                "_id": mock_signal_id,
                "call_id": "call-123",
                "recipient_id": 20,
                "type": "offer",
                "payload": {"type": "offer", "sdp": "v=0\r\no=- 123 2 IN IP4 127.0.0.1"},
            }
        ]

        with self.app.test_request_context(
            "/api/complaints/100/calls/call-123/signals",
            method="GET",
        ):
            g.user_id = 20
            g.user_role = "lawyer"
            response, code = case_management.case_call_signals.__wrapped__(100, "call-123")
            data = response.get_json()
            self.assertEqual(code, 200)
            self.assertEqual(len(data["signals"]), 1)
            self.assertEqual(data["signals"][0]["type"], "offer")

    def test_ice_server_configuration_with_turn(self):
        with patch.dict(
            os.environ,
            {
                "WEBRTC_STUN_URLS": "stun:stun.example.com:3478",
                "TURN_URLS": "turn:turn.example.com:3478,turns:turn.example.com:5349",
                "TURN_SHARED_SECRET": "test-super-secret",
            },
        ):
            ice_servers, turn_configured = case_management._ice_server_configuration(42)
            self.assertTrue(turn_configured)
            self.assertEqual(len(ice_servers), 2)
            # STUN server
            self.assertEqual(ice_servers[0]["urls"], ["stun:stun.example.com:3478"])
            # TURN server with ephemeral REST credentials
            turn_entry = ice_servers[1]
            self.assertIn("turn:turn.example.com:3478", turn_entry["urls"])
            self.assertTrue(turn_entry["username"].endswith(":42"))
            self.assertTrue(len(turn_entry["credential"]) > 10)

