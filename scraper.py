import json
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

    result = _try_json_ld(soup)
    if result is not None:
        return result

    result = _try_meta(soup)
    if result is not None:
        return result

    result = _try_data_attrs(soup)
    if result is not None:
        return result

    text = soup.get_text()
    keyword = re.search(r"(?:price|our\s*price|sale\s*price|now|total)[:\s]*[\$€£¥]?\s*([\d,]+\.?\d{0,2})", text, re.IGNORECASE)
    if keyword:
        val = _normalize_price(keyword.group(1))
        if val is not None and val > 0:
            return val

    bare = re.search(r"[\$€£¥]\s*([\d,]+\.?\d{0,2})", text)
    if bare:
        val = _normalize_price(bare.group(1))
        if val is not None and val > 0:
            return val

    all_prices = re.findall(r"([\d,]+\.?\d{0,2})", text)
    for p in all_prices:
        val = _normalize_price(p)
        if val is not None and val > 0:
            return val

    return None


def _try_json_ld(soup):
    for script in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(script.string)
            items = data if isinstance(data, list) else [data]
            for item in items:
                offers = item.get("offers") or (item.get("mainEntity") or {}).get("offers")
                if offers:
                    price = offers.get("price") or offers.get("lowPrice")
                    if price is not None:
                        return float(price)
                raw_price = item.get("price")
                if raw_price is not None:
                    try:
                        return float(raw_price)
                    except (ValueError, TypeError):
                        pass
        except (json.JSONDecodeError, AttributeError, TypeError):
            pass
    return None


def _try_meta(soup):
    selectors = [
        'meta[property="og:price:amount"]',
        'meta[property="product:price:amount"]',
        'meta[name="price"]',
        'meta[itemprop="price"]',
    ]
    for sel in selectors:
        el = soup.select_one(sel)
        if el and el.get("content"):
            try:
                val = float(re.sub(r"[^0-9.]", "", el["content"]))
                if val > 0:
                    return val
            except (ValueError, TypeError):
                pass
    return None


def _try_data_attrs(soup):
    price_el = soup.select_one(
        "[data-price], [data-automation-id*='price'], "
        "[data-testid*='price'], [class*='price'], [class*='Price']"
    )
    if price_el:
        raw = price_el.get("data-price") or price_el.get_text(strip=True)
        return _parse_price(raw)
    return None


def _parse_price(raw):
    match = re.search(r"[\$€£¥]?\s*([\d,]+\.?\d{0,2})", raw)
    if match:
        return _normalize_price(match.group(1))
    return None


def _normalize_price(value):
    try:
        return float(value.replace(",", ""))
    except ValueError:
        return None


def check_price(url, threshold, selector=None):
    html = fetch_page(url)
    price = extract_price(html, selector)
    if price is None:
        return None, None
    below = price <= threshold
    return price, below
