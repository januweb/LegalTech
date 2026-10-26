from pathlib import Path
import sys
import unittest
import uuid
from unittest.mock import Mock, patch

from flask import Flask, g

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BACKEND_DIR / "routes"))

import case_management


class CaseDocumentDeletionTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.database = Mock()
        self.app.extensions["mongo_db"] = self.database

    def _delete(self, document, authorization=( {"id": 12}, None)):
        self.database.generated_documents.find_one.return_value = document
        with self.app.test_request_context(
            "/api/complaints/12/documents/7",
            method="DELETE",
        ):
            g.user_id = 4
            g.user_role = "customer"
            with patch.object(
                case_management,
                "_get_authorized_complaint",
                return_value=authorization,
            ):
                return case_management.delete_complaint_document.__wrapped__(12, 7)

    def test_deletes_authorized_document_file_and_metadata(self):
        documents_dir = BACKEND_DIR / "documents"
        directory_existed = documents_dir.exists()
        documents_dir.mkdir(exist_ok=True)
        file_path = documents_dir / f"delete-test-{uuid.uuid4().hex}.pdf"
        file_path.write_bytes(b"test document")
        try:
            response, status = self._delete({
                "id": 7,
                "complaint_id": 12,
                "document_type": "legal_brief_dossier",
                "file_path": str(file_path),
            })
        finally:
            if file_path.exists():
                file_path.unlink()
            if not directory_existed and not any(documents_dir.iterdir()):
                documents_dir.rmdir()

        self.assertEqual(status, 200)
        self.assertEqual(response.get_json()["status"], "success")
        self.assertFalse(file_path.exists())
        self.database.generated_documents.delete_one.assert_called_once_with({
            "id": 7,
            "complaint_id": 12,
            "document_type": "legal_brief_dossier",
        })

    def test_rejects_document_paths_outside_the_documents_directory(self):
        file_path = BACKEND_DIR / f"protected-{uuid.uuid4().hex}.pdf"
        file_path.write_bytes(b"keep this file")
        try:
            response, status = self._delete({
                "id": 7,
                "complaint_id": 12,
                "document_type": "legal_brief_dossier",
                "file_path": str(file_path),
            })
            self.assertEqual(status, 403)
            self.assertEqual(response.get_json()["message"], "Invalid document path.")
            self.database.generated_documents.delete_one.assert_not_called()
            self.assertTrue(file_path.exists())
        finally:
            file_path.unlink(missing_ok=True)

    def test_checks_case_access_before_looking_up_or_deleting_document(self):
        denied = (
            self.app.response_class(
                '{"status":"error","message":"Forbidden"}',
                status=403,
                mimetype="application/json",
            ),
            403,
        )
        response, status = self._delete(None, authorization=(None, denied))

        self.assertEqual(status, 403)
        self.assertEqual(response.get_json()["message"], "Forbidden")
        self.database.generated_documents.find_one.assert_not_called()
        self.database.generated_documents.delete_one.assert_not_called()

    def test_reports_missing_document(self):
        response, status = self._delete(None)

        self.assertEqual(status, 404)
        self.database.generated_documents.delete_one.assert_not_called()


if __name__ == "__main__":
    unittest.main()
