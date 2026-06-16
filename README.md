# Price Watch Scraper

CLI tool for monitoring product prices on web pages with configurable scraping intervals, CSS selector parsing, and email alerts on price drops.

## Features

- Configurable product URL and CSS selector parsing
- Polling-based monitoring with configurable intervals
- Terminal and email alerts on price drops
- JSON configuration file

## Local Setup

```bash
pip install -r requirements.txt
cp config.example.json config.json
# Edit config.json with your target URLs and selectors
python main.py
```

## CI

This project uses GitHub Actions for automated linting on push/PR to main.
