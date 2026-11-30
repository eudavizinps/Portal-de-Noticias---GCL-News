"""Prepare reviewed D1 updates from a private export of public article metadata.

Usage: python scripts/prepare_news_repairs.py PATH_TO_WRANGLER_JSON
The script writes SQL batches and a review manifest to the system temp folder.
It does not execute SQL or access credentials.
"""

from __future__ import annotations

import concurrent.futures
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import tempfile
import urllib.request


class MetaDescription(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.description = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "meta":
            return
        item = dict(attrs)
        if item.get("property") == "og:description" and item.get("content"):
            self.description = item["content"] or ""
        elif item.get("name") == "description" and item.get("content") and not self.description:
            self.description = item["content"] or ""


def clean(text: str) -> str:
    for _ in range(2):
        text = html.unescape(text)
    return re.sub(r"\s+([,.;:!?])", r"\1", re.sub(r"\s+", " ", text)).strip()


def complete_summary(text: str) -> str:
    text = clean(text)
    if len(text) > 350:
        text = text[:350].rsplit(" ", 1)[0]
    sentences = list(re.finditer(r"[.!?](?=\s|$)", text))
    if sentences and sentences[-1].end() >= 65:
        text = text[:sentences[-1].end()]
    elif text and text[-1] not in ".!?…":
        text += "…"
    return text


def article_body(page: str) -> str:
    def find_body(value: object) -> str:
        if isinstance(value, dict):
            body = value.get("articleBody")
            if isinstance(body, str) and body.strip():
                return body
            for child in value.values():
                found = find_body(child)
                if found:
                    return found
        elif isinstance(value, list):
            for child in value:
                found = find_body(child)
                if found:
                    return found
        return ""

    for script in re.findall(r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', page, re.I | re.S):
        try:
            found = find_body(json.loads(script))
            if found:
                return found
        except ValueError:
            continue
    return ""


def fetch_canaltech(row: dict) -> tuple[str, str | None, str | None]:
    request = urllib.request.Request(row["source_url"], headers={
        "User-Agent": "Mozilla/5.0 (compatible; GCLNEWS editorial repair)",
        "Accept-Encoding": "identity",
    })
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            if response.status != 200:
                return row["id"], None, f"HTTP {response.status}"
            page = response.read(400_000).decode(response.headers.get_content_charset() or "utf-8", "replace")
        parser = MetaDescription()
        parser.feed(page)
        summary = complete_summary(article_body(page) or parser.description)
        if len(summary) < 50 or "&" in summary and re.search(r"&[a-z]+;", summary):
            return row["id"], None, "Descrição ausente ou malformada"
        return row["id"], summary, None
    except Exception as error:
        return row["id"], None, str(error)[:120]


def quote(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def main() -> None:
    rows = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8-sig"))[0]["results"]
    active = {row["id"]: row for row in rows}
    fixes: dict[str, dict[str, str]] = {}
    errors: list[dict[str, str]] = []

    # Remove the automatic attribution appended by WordPress RSS, or a repeated
    # headline appended to a Tecnoblog excerpt.
    for row in rows:
        if row["language"] != "pt" or row["source_name"] == "Canaltech":
            continue
        excerpt = clean(row["excerpt"])
        excerpt = re.sub(r"\s+O post\s+.+?\s+apareceu primeiro em\s+.+$", "", excerpt, flags=re.I).strip()
        title = row["title"]
        if excerpt.endswith(title) and len(excerpt) > len(title) + 30:
            excerpt = excerpt[: -len(title)].rstrip(" .") + "."
        if excerpt and excerpt[-1] not in ".!?…":
            excerpt += "."
        if excerpt != row["excerpt"] and len(excerpt) >= 35:
            fixes[row["id"]] = {"excerpt_pt": excerpt}

    canaltech = [row for row in rows if row["language"] == "pt" and row["source_name"] == "Canaltech"]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for article_id, summary, error in pool.map(fetch_canaltech, canaltech):
            if summary:
                fixes[article_id] = {"excerpt_pt": summary}
            else:
                errors.append({"id": article_id, "error": error or "Erro desconhecido"})

    # These titles were published in English by Brazilian feeds. Proper names
    # remain intact; the editorial headline is written in Portuguese.
    fixes.setdefault("f5e4694aa431852595", {})["title_pt"] = "Como a energia renovável pode dar vantagem competitiva ao Brasil"
    fixes.setdefault("2770e76c6e97e5babd", {})["title_pt"] = "Análise: Pikmin 4 Nintendo Switch 2 Edition + Dandori Academy"

    output = Path(tempfile.gettempdir()) / "gcl-news-repairs"
    output.mkdir(exist_ok=True)
    statements: list[str] = []
    for article_id, columns in fixes.items():
        if article_id not in active:
            continue
        updates = ", ".join(f"{column}={quote(value)}" for column, value in columns.items())
        statements.append(f"UPDATE articles SET {updates} WHERE id={quote(article_id)} AND active=1;")
    for number, start in enumerate(range(0, len(statements), 80), 1):
        (output / f"batch-{number:02d}.sql").write_text("\n".join(statements[start:start + 80]) + "\n", encoding="utf-8")
    manifest = {"article_count": len(rows), "fixes": fixes, "errors": errors, "sql_batches": (len(statements) + 79) // 80}
    (output / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"canaltech": len(canaltech), "canaltech_fixed": len(canaltech) - len(errors),
                      "canaltech_failed": len(errors), "total_fixes": len(statements),
                      "sql_batches": manifest["sql_batches"], "output": str(output)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
