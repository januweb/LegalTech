from datetime import datetime, timezone
from flask import Blueprint, current_app, g, jsonify, request
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

try:
    from middleware.auth import token_required
except ImportError:
    from backend.middleware.auth import token_required

notifications_bp = Blueprint("notifications", __name__)


def _next_id(database, collection_name: str) -> int:
    counter = database.counters.find_one_and_update(
        {"_id": collection_name},
        {"$inc": {"sequence": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return counter["sequence"]


def create_notification(
    database,
    user_id: int,
    title: str,
    message: str,
    category: str = "Matter Update",
    type_: str = "general",
    case_id: int = None,
    link: str = None,
):
    """Create a persistent genuine notification for a user."""
    if not user_id or not hasattr(database, "notifications") or database.notifications is None:
        return None

    now = datetime.now(timezone.utc)
    try:
        notif_id = _next_id(database, "notifications")
    except Exception:
        notif_id = 1

    resolved_link = link or (f"/cases/{case_id}" if case_id else "/dashboard")
    doc = {
        "id": notif_id,
        "user_id": int(user_id),
        "title": title.strip(),
        "message": message.strip(),
        "category": category,
        "type": type_,
        "case_id": int(case_id) if case_id is not None else None,
        "link": resolved_link,
        "action_link": resolved_link,
        "is_read": False,
        "created_at": now.isoformat(),
        "timestamp": now.isoformat(),
    }

    try:
        database.notifications.insert_one(doc)
        doc.pop("_id", None)
        return doc
    except PyMongoError:
        current_app.logger.exception("Failed to insert notification for user %s", user_id)
        return None


@notifications_bp.get("/api/notifications")
@token_required
def get_notifications():
    database = current_app.extensions["mongo_db"]
    try:
        docs = list(
            database.notifications.find(
                {"user_id": g.user_id},
                {"_id": False},
            )
            .sort("id", -1)
            .limit(60)
        )

        unread_count = database.notifications.count_documents(
            {"user_id": g.user_id, "is_read": False}
        )

        return (
            jsonify({
                "status": "success",
                "notifications": docs,
                "unread_count": unread_count,
            }),
            200,
        )
    except PyMongoError:
        current_app.logger.exception("Failed to fetch notifications for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not retrieve notifications."}), 500


@notifications_bp.post("/api/notifications/<int:notification_id>/read")
@token_required
def mark_notification_read(notification_id: int):
    database = current_app.extensions["mongo_db"]
    try:
        res = database.notifications.update_one(
            {"id": notification_id, "user_id": g.user_id},
            {"$set": {"is_read": True}},
        )
        if res.matched_count == 0:
            return jsonify({"status": "error", "message": "Notification not found."}), 404

        unread_count = database.notifications.count_documents(
            {"user_id": g.user_id, "is_read": False}
        )

        return (
            jsonify({
                "status": "success",
                "message": "Notification marked as read.",
                "unread_count": unread_count,
            }),
            200,
        )
    except PyMongoError:
        current_app.logger.exception("Failed to mark notification %s read", notification_id)
        return jsonify({"status": "error", "message": "Could not update notification."}), 500


@notifications_bp.post("/api/notifications/read-all")
@token_required
def mark_all_notifications_read():
    database = current_app.extensions["mongo_db"]
    try:
        database.notifications.update_many(
            {"user_id": g.user_id, "is_read": False},
            {"$set": {"is_read": True}},
        )
        return (
            jsonify({
                "status": "success",
                "message": "All notifications marked as read.",
                "unread_count": 0,
            }),
            200,
        )
    except PyMongoError:
        current_app.logger.exception("Failed to mark all notifications read for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not mark notifications as read."}), 500


@notifications_bp.post("/api/notifications/read-case-chat/<int:case_id>")
@token_required
def mark_case_chat_read(case_id: int):
    database = current_app.extensions["mongo_db"]
    try:
        # Mark direct message notifications for this case as read
        database.notifications.update_many(
            {"user_id": g.user_id, "case_id": case_id, "type": "direct_message"},
            {"$set": {"is_read": True}},
        )
        # Mark unread direct messages in this case as read
        database.case_direct_messages.update_many(
            {"complaint_id": case_id, "sender_id": {"$ne": g.user_id}},
            {"$addToSet": {"read_by": g.user_id}},
        )
        return jsonify({"status": "success", "message": "Case chat read status updated."}), 200
    except PyMongoError:
        current_app.logger.exception("Failed to update case chat read status for case %s", case_id)
        return jsonify({"status": "error", "message": "Could not update case chat read status."}), 500

