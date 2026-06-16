import smtplib
import json
from email.message import EmailMessage


def terminal_alert(url, price, threshold):
    msg = (
        f"\n{'=' * 50}\n"
        f"  PRICE DROP ALERT\n"
        f"{'=' * 50}\n"
        f"  Product : {url}\n"
        f"  Price   : ${price:.2f}\n"
        f"  Threshold: ${threshold:.2f}\n"
        f"{'=' * 50}\n"
    )
    print(msg)


def email_alert(url, price, threshold, smtp_config):
    msg = EmailMessage()
    msg["Subject"] = f"Price Drop Alert — ${price:.2f}"
    msg["From"] = smtp_config["from"]
    msg["To"] = smtp_config["to"]
    body = (
        f"A product price has dropped below your threshold.\n\n"
        f"  URL       : {url}\n"
        f"  Price     : ${price:.2f}\n"
        f"  Threshold : ${threshold:.2f}\n"
    )
    msg.set_content(body)

    with smtplib.SMTP(smtp_config["host"], smtp_config.get("port", 587)) as server:
        if smtp_config.get("tls", True):
            server.starttls()
        server.login(smtp_config["user"], smtp_config["password"])
        server.send_message(msg)

    print(f"[email] Alert sent to {smtp_config['to']}")


def send_alert(url, price, threshold, config):
    terminal_alert(url, price, threshold)
    if config.get("smtp"):
        email_alert(url, price, threshold, config["smtp"])
