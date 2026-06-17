#!/usr/bin/env python3
import sys
from flask import Flask, request, jsonify
from alert import email_alert

app = Flask(__name__)


@app.after_request
def add_cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
    return response


@app.route("/api/send-alert", methods=["POST", "OPTIONS"])
def send_alert():
    if request.method == "OPTIONS":
        return "", 204

    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "No JSON payload"}), 400

    for field in ("url", "price", "threshold", "smtp"):
        if field not in data:
            return jsonify({"error": f"Missing field: {field}"}), 400

    smtp = data["smtp"]
    for field in ("host", "port", "user", "password", "from", "to"):
        if field not in smtp:
            return jsonify({"error": f"Missing SMTP field: {field}"}), 400

    try:
        email_alert(data["url"], data["price"], data["threshold"], smtp)
        return jsonify({"status": "ok", "message": f"Alert sent to {smtp['to']}"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/test-email", methods=["POST", "OPTIONS"])
def test_email():
    if request.method == "OPTIONS":
        return "", 204

    data = request.get_json(silent=True)
    if not data or "smtp" not in data:
        return jsonify({"error": "SMTP config required"}), 400

    try:
        email_alert("Test email from Price Watch Scraper", 0, 0, data["smtp"])
        return jsonify({"status": "ok", "message": f"Test email sent to {data['smtp']['to']}"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    print(f"Email alert server on http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=True)
