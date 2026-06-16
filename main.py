#!/usr/bin/env python3
import argparse
import json
import os
import sys
import time

from scraper import check_price
from alert import send_alert


def load_config(path):
    with open(path, "r") as f:
        return json.load(f)


def main():
    parser = argparse.ArgumentParser(
        description="Web scraper that monitors product prices and alerts on drops."
    )
    parser.add_argument("url", nargs="?", help="Product URL to scrape")
    parser.add_argument(
        "-t", "--threshold", type=float, help="Price threshold in dollars"
    )
    parser.add_argument(
        "-s", "--selector", help="CSS selector for the price element"
    )
    parser.add_argument(
        "-c",
        "--config",
        default="config.json",
        help="Path to JSON config file (default: config.json)",
    )
    parser.add_argument(
        "-i",
        "--interval",
        type=int,
        default=0,
        help="Polling interval in minutes (0 = run once)",
    )
    parser.add_argument(
        "--alert-terminal",
        action="store_true",
        default=True,
        help="Print alert to terminal (default: true)",
    )
    parser.add_argument(
        "--alert-email",
        action="store_true",
        help="Send alert via email (requires SMTP config)",
    )

    args = parser.parse_args()

    url = args.url
    threshold = args.threshold
    selector = args.selector

    config = {"alert_terminal": True, "smtp": None}
    if os.path.exists(args.config):
        file_config = load_config(args.config)
        config.update(file_config)

    if not url:
        url = config.get("url")
    if threshold is None:
        threshold = config.get("threshold")
    if not selector:
        selector = config.get("selector")

    if not url or threshold is None:
        print("Error: URL and threshold are required (via CLI or config.json).")
        sys.exit(1)

    if not config.get("alert_terminal") and not config.get("smtp"):
        print("Warning: No alert method configured.")

    if args.alert_email:
        if not config.get("smtp"):
            print("Error: --alert-email requires SMTP config in config.json")
            sys.exit(1)

    print(f"Monitoring {url}")
    print(f"Threshold: ${threshold:.2f}")
    print(f"Selector: {selector or 'auto-detect'}")
    if args.interval:
        print(f"Polling every {args.interval} minute(s). Press Ctrl+C to stop.\n")

    try:
        while True:
            price, below = check_price(url, threshold, selector)
            if price is None:
                print("[!] Could not extract price — the page structure may have changed.")
            else:
                status = "BELOW threshold!" if below else "above threshold"
                print(f"  Price: ${price:.2f} ({status})")
                if below:
                    send_alert(url, price, threshold, config)

            if args.interval:
                time.sleep(args.interval * 60)
            else:
                break
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
