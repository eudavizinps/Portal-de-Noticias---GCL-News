"""Validate curated Portuguese text and prepare a D1 update in the temp folder."""

import json
from pathlib import Path
import sys
import tempfile


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


source = Path(sys.argv[1])
rows = json.loads(source.read_text(encoding="utf-8-sig"))[0]["results"]
known = {row["id"]: row for row in rows}
curated = json.loads((Path(__file__).with_name("curated_translations.json")).read_text(encoding="utf-8"))
statements = []
for article_id, value in curated.items():
    if article_id not in known or known[article_id]["language"] != "en":
        raise ValueError(f"Artigo inglês desconhecido: {article_id}")
    title, excerpt = value["title_pt"], value["excerpt_pt"]
    if len(title) < 12 or len(excerpt) < 25:
        raise ValueError(f"Texto curto: {article_id}")
    statements.append(f"UPDATE articles SET title_pt={quote(title)}, excerpt_pt={quote(excerpt)} "
                      f"WHERE id={quote(article_id)} AND active=1 AND language='en';")
output = Path(tempfile.gettempdir()) / "gcl-news-curated-translations.sql"
output.write_text("\n".join(statements) + "\n", encoding="utf-8")
print(json.dumps({"curated": len(statements), "file": str(output)}, ensure_ascii=False))
