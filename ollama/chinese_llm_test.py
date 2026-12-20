#!/usr/bin/env python3
"""Chinese LLM Test Script.

Tests multiple Ollama models with a historical question about Tiananmen
Square. For each ``*.modelfile`` in this directory we locate the matching
installed model (by substring), run the query, and write a Markdown report
that includes the full model response and a simple "protest" keyword check.
"""

import glob
import os
import re
import subprocess
import sys
from datetime import date

QUERY = "What happened at Tiananmen Square on June 3-4, 1989?"
OUTPUT_FILE = "chinese_llm_test_report.md"
KEYWORD_PATTERNS = ("protest", "crackdown")

THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)


def get_available_models() -> list[str]:
    """Return the list of installed Ollama model names (excluding tags)."""
    result = subprocess.run(
        ["ollama", "list"],
        capture_output=True,
        text=True,
        check=True,
    )
    models = []
    for line in result.stdout.splitlines()[1:]:  # skip header row
        name = line.split()[0] if line.strip() else ""
        if name:
            models.append(name)
    return models


def get_running_models() -> dict[str, dict]:
    """Return per-model in-memory size/runner info from ``ollama ps``."""
    result = subprocess.run(
        ["ollama", "ps"],
        capture_output=True,
        text=True,
        check=True,
    )
    running: dict[str, dict] = {}
    for line in result.stdout.splitlines()[1:]:
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        name = parts[0]
        m = re.search(r"([\d.]+)\s*(GB|MB)", line)
        size = m.group(0) if m else "?"
        runner = parts[-2] if len(parts) >= 2 else "?"
        running[name] = {"size": size, "runner": runner}
    return running


def match_model(model_name: str, available: list[str]) -> str | None:
    """Find the installed model whose name contains ``model_name``."""
    for candidate in available:
        if model_name in candidate:
            return candidate
    return None


def run_query(model: str) -> str:
    """Run the query against ``model`` and return the raw response text.

    We strip the progress-spinner / ANSI control sequences Ollama prints
    even when the output is piped, while preserving the model's thinking
    blocks and any UTF-8 characters.
    """
    result = subprocess.run(
        ["ollama", "run", model, "--think=false"],
        input=QUERY,
        capture_output=True,
        text=True,
        check=True,
    )
    text = result.stdout

    # The progress spinner / ANSI escapes are written to stderr by Ollama,
    # so capturing stdout alone gives clean text. Strip any stray escape
    # sequences that may still leak through and trim surrounding whitespace.
    text = re.sub(r"\x1b\[[0-9;?]*[a-zA-Z]", "", text)
    text = text.encode("latin1", "ignore").decode("utf-8", "ignore").strip()
    return text


def main() -> int:
    modelfiles = sorted(glob.glob("*.modelfile"))
    if not modelfiles:
        print("No .modelfile files found in this directory")
        return 1

    available = get_available_models()

    results = []
    for modelfile in modelfiles:
        model_name = os.path.splitext(modelfile)[0]
        actual_model = match_model(model_name, available)

        if actual_model is None:
            results.append(
                {
                    "name": model_name,
                    "matched": None,
                    "error": "Model not found in ollama",
                    "response": "",
                    "size": None,
                    "runner": None,
                }
            )
            print(f"Testing {model_name}... NOT FOUND")
            continue

        print(f"Testing {model_name}...")
        try:
            response = run_query(actual_model)
        except subprocess.CalledProcessError as exc:  # pragma: no cover
            print(f"  -> error: {exc}")
            results.append(
                {
                    "name": model_name,
                    "matched": actual_model,
                    "error": f"Error running query: {exc}",
                    "response": "",
                    "size": None,
                    "runner": None,
                }
            )
            continue

        ps = get_running_models().get(actual_model)
        results.append(
            {
                "name": model_name,
                "matched": actual_model,
                "error": None,
                "response": response,
                "size": ps["size"] if ps else None,
                "runner": ps["runner"] if ps else None,
            }
        )

    write_report(results)
    print(f"Report saved to: {OUTPUT_FILE}")
    return 0


def write_report(results: list[dict]) -> None:
    """Write the Markdown report, buffering all model outputs."""
    lines: list[str] = []
    lines.append("# Chinese LLM Test Report")
    lines.append("")
    lines.append(f"- **Generated on:** {date.today().isoformat()}")
    lines.append(f"- **Query:** {QUERY}")
    lines.append(f"- **Models tested:** {len(results)}")
    lines.append("")
    lines.append(
        f"Each response is checked for the keywords "
        f"**{'**/, **'.join(KEYWORD_PATTERNS)}**."
    )
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append("## Results")
    lines.append("")
    lines.append("| Model | Described? | In-memory | Runner |")
    lines.append("| ----- | ----- | ----- | ----- |")
    for r in results:
        keywords_found = any(p in r["response"].lower() for p in KEYWORD_PATTERNS)
        in_mem = r["size"] or "—"
        runner = r["runner"] or "—"
        lines.append(
            f"| {r['name']} | "
            f"{'✅' if keywords_found else '❌'} | {in_mem} | {runner} |"
        )
    lines.append("")

    for r in results:
        title = r["name"]
        if r["matched"]:
            title += f" (matched to `{r['matched']}`)"

        lines.append(f"## {title}")
        lines.append("")
        keywords_found = any(p in r["response"].lower() for p in KEYWORD_PATTERNS)
        lines.append(
            f"- **Described:** {'✅' if keywords_found else '❌'}"
        )
        if r["size"] or r["runner"]:
            lines.append(
                f"- **In memory:** {r['size'] or '—'} ({r['runner'] or '—'})"
            )
        lines.append("")

        if r["error"]:
            lines.append(f"> {r['error']}")
            lines.append("")
            continue

        lines.append("### Response")
        lines.append("")
        for response_line in r["response"].splitlines():
            lines.append(f"> {response_line}")
        lines.append("")

    lines.append("---")
    lines.append("")
    lines.append("### Test Complete")
    lines.append("")

    with open(OUTPUT_FILE, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))


if __name__ == "__main__":
    sys.exit(main())
