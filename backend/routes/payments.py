"""Case Payments & Blockchain Verification Routes.

Provides secure payment initiation, status tracking, and blockchain verification
for legal fees and matter representation between clients and advocates.
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone

from flask import Blueprint, current_app, g, jsonify, request
from pymongo.errors import PyMongoError

try:
    from middleware.auth import token_required
except ImportError:
    from backend.middleware.auth import token_required

try:
    from blockchain_verifier import get_blockchain_verifier
except ImportError:
    from backend.blockchain_verifier import get_blockchain_verifier

payments_bp = Blueprint("payments", __name__)


def _next_id(database, collection_name: str) -> int:
    counter = database.counters.find_one_and_update(
        {"_id": collection_name},
        {"$inc": {"sequence": 1}},
        upsert=True,
        return_document=True,
    )
    return counter["sequence"]


def _get_authorized_complaint_for_payments(database, complaint_id: int):
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return None, (jsonify(status="error", message="Complaint matter not found."), 404)

    user_id = g.user_id
    role = g.user_role

    # Private payments are only valid after case acceptance
    if not complaint.get("assigned_lawyer_id"):
        return None, (
            jsonify(
                status="error",
                message="Payments are only available after an advocate accepts the matter.",
            ),
            403,
        )

    if role == "customer":
        if complaint.get("user_id") != user_id:
            return None, (
                jsonify(status="error", message="You do not have access to this matter."),
                403,
            )
    elif role == "lawyer":
        if complaint.get("assigned_lawyer_id") != user_id:
            return None, (
                jsonify(status="error", message="This matter is not assigned to your practice."),
                403,
            )
    else:
        return None, (jsonify(status="error", message="Unauthorized role."), 403)

    return complaint, None


@payments_bp.get("/api/complaints/<int:complaint_id>/payments")
@token_required
def list_payments(complaint_id: int):
    database = current_app.extensions["mongo_db"]
    complaint, err_resp = _get_authorized_complaint_for_payments(database, complaint_id)
    if err_resp:
        return err_resp

    try:
        payments = list(
            database.payments.find(
                {"complaint_id": complaint_id},
                {"_id": False},
            ).sort("created_at", -1)
        )
        verifier = get_blockchain_verifier()
        return (
            jsonify(
                status="success",
                complaint_id=complaint_id,
                count=len(payments),
                network_info=verifier.network_config,
                payments=payments,
            ),
            200,
        )
    except PyMongoError:
        current_app.logger.exception("Failed to fetch payments for complaint %s", complaint_id)
        return jsonify(status="error", message="Could not retrieve payments."), 500


@payments_bp.post("/api/complaints/<int:complaint_id>/payments/initiate")
@token_required
def initiate_payment(complaint_id: int):
    if g.user_role != "customer":
        return (
            jsonify(status="error", message="Only clients can initiate matter payments."),
            403,
        )

    database = current_app.extensions["mongo_db"]
    complaint, err_resp = _get_authorized_complaint_for_payments(database, complaint_id)
    if err_resp:
        return err_resp

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", message="Send payment details as JSON."), 400

    raw_amount = data.get("amount")
    try:
        amount = float(raw_amount)
        if amount <= 0 or amount > 1000000:
            raise ValueError()
    except (TypeError, ValueError):
        return (
            jsonify(status="error", message="Amount must be a positive number up to ₹10,00,000."),
            400,
        )

    currency = str(data.get("currency", "INR")).strip().upper()
    if currency not in ("INR", "USD", "ETH", "POL"):
        currency = "INR"

    purpose = str(data.get("purpose", "")).strip()
    if not purpose:
        purpose = "Legal Consultation & Representation Fee"
    if len(purpose) > 255:
        purpose = purpose[:255]

    verifier = get_blockchain_verifier()
    now = datetime.now(timezone.utc)
    payment_ref = f"PAY-2026-{uuid.uuid4().hex[:8].upper()}"

    audit_hash = verifier.compute_audit_hash(
        payment_reference=payment_ref,
        amount=amount,
        currency=currency,
        complaint_id=complaint_id,
        payer_id=g.user_id,
        recipient_id=complaint["assigned_lawyer_id"],
        timestamp=now,
    )

    payment_record = {
        "id": _next_id(database, "payments"),
        "payment_reference": payment_ref,
        "complaint_id": complaint_id,
        "payer_id": g.user_id,
        "recipient_id": complaint["assigned_lawyer_id"],
        "amount": round(amount, 2),
        "currency": currency,
        "purpose": purpose,
        "status": "pending",
        "mode": os.getenv("PAYMENT_MODE", "testnet"),
        "blockchain": {
            "network": verifier.network,
            "chain_id": verifier.network_config["chain_id"],
            "audit_hash": audit_hash,
            "tx_hash": None,
            "verified": False,
            "confirmations": 0,
        },
        "created_at": now,
        "updated_at": now,
        "status_history": [
            {
                "status": "pending",
                "timestamp": now.isoformat(),
                "note": "Payment initiated by client.",
            }
        ],
    }

    try:
        database.payments.insert_one(payment_record)
        payment_record.pop("_id", None)

        # Post notice to case direct messages
        msg_id = _next_id(database, "case_direct_messages")
        sys_msg = {
            "id": msg_id,
            "complaint_id": complaint_id,
            "sender_id": g.user_id,
            "sender_role": "customer",
            "sender_name": "System Payment Notice",
            "message": f"💳 Payment Invoice Initiated: {currency} {amount:,.2f} for '{purpose}'. Ref: {payment_ref}. Status: Pending Verification.",
            "created_at": now,
            "read_by": [g.user_id],
        }
        database.case_direct_messages.insert_one(sys_msg)

        return (
            jsonify(
                status="success",
                message="Payment invoice initiated.",
                payment=payment_record,
                network_info=verifier.network_config,
            ),
            201,
        )
    except PyMongoError:
        current_app.logger.exception("Failed to save payment record.")
        return jsonify(status="error", message="Could not initiate payment."), 500


@payments_bp.post("/api/complaints/<int:complaint_id>/payments/<payment_reference>/verify")
@token_required
def verify_payment(complaint_id: int, payment_reference: str):
    database = current_app.extensions["mongo_db"]
    complaint, err_resp = _get_authorized_complaint_for_payments(database, complaint_id)
    if err_resp:
        return err_resp

    payment = database.payments.find_one(
        {"payment_reference": payment_reference, "complaint_id": complaint_id}
    )
    if not payment:
        return jsonify(status="error", message="Payment record not found."), 404

    # Caller must be the payer
    if payment["payer_id"] != g.user_id:
        return (
            jsonify(status="error", message="Only the paying client can verify this transaction."),
            403,
        )

    # Idempotent response if already successful
    if payment["status"] == "successful":
        payment.pop("_id", None)
        return (
            jsonify(
                status="success",
                message="Payment is already verified and confirmed.",
                payment=payment,
            ),
            200,
        )

    data = request.get_json(silent=True) or {}
    tx_hash = data.get("tx_hash", "").strip()

    verifier = get_blockchain_verifier()
    valid_format, fmt_err = verifier.validate_tx_format(tx_hash)
    if not valid_format:
        return jsonify(status="error", message=fmt_err), 400

    # Replay attack prevention check
    replay_safe, replay_err = verifier.check_replay_attack(
        database, tx_hash, payment_reference
    )
    if not replay_safe:
        return jsonify(status="error", message=replay_err), 409

    # Blockchain on-chain/testnet verification
    verify_result = verifier.verify_on_chain(tx_hash)
    if not verify_result.get("verified"):
        return (
            jsonify(
                status="error",
                message=verify_result.get(
                    "error", "Transaction could not be verified on the blockchain."
                ),
                verification_details=verify_result,
            ),
            400,
        )

    now = datetime.now(timezone.utc)
    updated_record = database.payments.find_one_and_update(
        {"payment_reference": payment_reference, "status": "pending"},
        {
            "$set": {
                "status": "successful",
                "updated_at": now,
                "blockchain.tx_hash": tx_hash.lower(),
                "blockchain.verified": True,
                "blockchain.block_number": verify_result.get("block_number"),
                "blockchain.confirmations": verify_result.get("confirmations", 1),
                "blockchain.verified_at": now.isoformat(),
                "blockchain.explorer_url": verify_result.get("explorer_url"),
            },
            "$push": {
                "status_history": {
                    "status": "successful",
                    "timestamp": now.isoformat(),
                    "note": f"Blockchain transaction {tx_hash} verified on {verifier.network}.",
                }
            },
        },
        return_document=True,
        projection={"_id": False},
    )

    if not updated_record:
        # Check if updated concurrently
        existing = database.payments.find_one(
            {"payment_reference": payment_reference}, {"_id": False}
        )
        return jsonify(status="success", payment=existing), 200

    # Post verified payment receipt in private direct chat
    msg_id = _next_id(database, "case_direct_messages")
    sys_msg = {
        "id": msg_id,
        "complaint_id": complaint_id,
        "sender_id": g.user_id,
        "sender_role": "customer",
        "sender_name": "Verified Payment Receipt",
        "message": (
            f"✅ Payment Confirmed: {updated_record['currency']} {updated_record['amount']:,.2f} "
            f"for '{updated_record['purpose']}'. Ref: {payment_reference}. "
            f"Blockchain Tx: {tx_hash[:10]}…{tx_hash[-8:]} ({verifier.network_config['name']})."
        ),
        "created_at": now,
        "read_by": [g.user_id],
    }
    database.case_direct_messages.insert_one(sys_msg)

    return (
        jsonify(
            status="success",
            message="Payment verified successfully via blockchain proof.",
            payment=updated_record,
        ),
        200,
    )


@payments_bp.post("/api/complaints/<int:complaint_id>/payments/<payment_reference>/cancel")
@token_required
def cancel_payment(complaint_id: int, payment_reference: str):
    database = current_app.extensions["mongo_db"]
    complaint, err_resp = _get_authorized_complaint_for_payments(database, complaint_id)
    if err_resp:
        return err_resp

    payment = database.payments.find_one(
        {"payment_reference": payment_reference, "complaint_id": complaint_id}
    )
    if not payment:
        return jsonify(status="error", message="Payment record not found."), 404

    if payment["payer_id"] != g.user_id:
        return (
            jsonify(status="error", message="Only the paying client can cancel this invoice."),
            403,
        )

    if payment["status"] == "successful":
        return (
            jsonify(status="error", message="Completed payments cannot be cancelled."),
            400,
        )

    now = datetime.now(timezone.utc)
    updated = database.payments.find_one_and_update(
        {"payment_reference": payment_reference, "status": "pending"},
        {
            "$set": {"status": "failed", "updated_at": now},
            "$push": {
                "status_history": {
                    "status": "failed",
                    "timestamp": now.isoformat(),
                    "note": "Payment cancelled by client.",
                }
            },
        },
        return_document=True,
        projection={"_id": False},
    )

    return jsonify(status="success", message="Payment cancelled.", payment=updated), 200
