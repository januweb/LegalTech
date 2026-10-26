import os
from functools import wraps

import jwt
from flask import current_app, g, jsonify, request


def token_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        secret = os.environ.get("JWT_SECRET")

        if not secret:
            current_app.logger.error("JWT_SECRET is not configured.")
            return jsonify({
                "status": "error",
                "message": "Authentication is not configured.",
            }), 500

        authorization = request.headers.get("Authorization", "").split()

        if (
            len(authorization) != 2
            or authorization[0].lower() != "bearer"
        ):
            return jsonify({
                "status": "error",
                "message": "A valid Bearer token is required.",
            }), 401

        try:
            claims = jwt.decode(
                authorization[1],
                secret,
                algorithms=["HS256"],
                options={"require": ["exp", "sub", "role"]},
            )
        except jwt.InvalidTokenError:
            return jsonify({
                "status": "error",
                "message": "Invalid or expired token.",
            }), 401

        user_id = claims.get("sub")
        role = claims.get("role")

        if (
            not isinstance(user_id, str)
            or not user_id.isdigit()
            or int(user_id) <= 0
            or not isinstance(role, str)
            or not role
        ):
            return jsonify({
                "status": "error",
                "message": "Invalid or expired token.",
            }), 401

        g.user_id = int(user_id)
        g.user_role = role
        return view(*args, **kwargs)

    return wrapped


def role_required(*roles):
    if not roles or any(not isinstance(role, str) or not role for role in roles):
        raise ValueError("At least one non-empty role must be specified.")

    def decorator(view):
        @wraps(view)
        @token_required
        def wrapped(*args, **kwargs):
            if g.user_role not in roles:
                return jsonify({
                    "status": "error",
                    "message": "You do not have permission to access this resource.",
                }), 403

            return view(*args, **kwargs)

        return wrapped

    return decorator
