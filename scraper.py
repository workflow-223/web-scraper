import re
import requests
from bs4 import BeautifulSoup


def fetch_page(url):
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/120.0.0.0 Safari/537.36"
        )
    }
    resp = requests.get(url, headers=headers, timeout=30)
    resp.raise_for_status()
    return resp.text


def extract_price(html, selector=None):
    soup = BeautifulSoup(html, "lxml")

    if selector:
        el = soup.select_one(selector)
        if el:
            raw = el.get_text(strip=True)
            return _parse_price(raw)
        return None

    price_patterns = [
        r"(?:price|our price|sale price|now|total)[:\s]*[\$€£¥]?\s*([\d,]+\.\d{2})",
        r"[\$€£¥]\s*([\d,]+\.\d{2})",
    ]

    text = soup.get_text()
    for pattern in price_patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            return _normalize_price(match.group(1))

    return None


def _parse_price(raw):
    match = re.search(r"[\$€£¥]?\s*([\d,]+\.\d{2})", raw)
    if match:
        return _normalize_price(match.group(1))
    return None


def _normalize_price(value):
    return float(value.replace(",", ""))


def check_price(url, threshold, selector=None):
    html = fetch_page(url)
    price = extract_price(html, selector)
    if price is None:
        return None, None
    below = price <= threshold
    return price, below
