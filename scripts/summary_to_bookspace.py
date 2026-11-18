#!/usr/bin/env python3
"""Convert an mdBook SUMMARY.md into a BOOKSPACE.md (see SPEC.md, section 3).

Usage:
  summary_to_bookspace.py BOOK [BOOK ...] [--dry-run] [--force] [--out DIR]

BOOK is either a SUMMARY.md file, or a folder containing one (the folder itself,
or its src/ subfolder, as in an mdBook project).

Never modifies SUMMARY.md. Writes BOOKSPACE.md next to it (or into --out).
Refuses to overwrite an existing BOOKSPACE.md unless --force is given.

What it changes:
  - drops a leading "# Summary" title line
  - `- [Title]()`  ->  `- Title`   (draft chapters become plain-text stubs)
  - a bare link line (mdBook prefix/suffix chapter) becomes a list item
  - adds frontmatter with the book title (from book.toml, else the folder name)
Everything else (links and paths, parts, separators, nesting, blank lines) is
copied through unchanged.

It also reports: counts, duplicate entries, links to files that don't exist,
pages in the book that no entry links to (these will show under "Unsorted"),
and mixed indent widths.
"""
import argparse
import re
import sys
import tomllib
from pathlib import Path
from urllib.parse import unquote

ITEM = re.compile(r"^(?P<indent>[ \t]*)(?P<bullet>[-*+])(?P<gap>[ \t]+)(?P<rest>.*)$")
LINK = re.compile(r"^\[(?P<title>.*)\]\((?P<target>[^)]*)\)\s*$")
BARE_LINK = re.compile(r"^\[(?P<title>.*)\]\((?P<target>[^)]*)\)\s*$")
FENCE = re.compile(r"^\s*(```|~~~)")
SEPARATOR = re.compile(r"^-{3,}\s*$")
PART = re.compile(r"^#\s+(?P<title>.+?)\s*$")


def find_summary(arg: Path) -> Path:
    if arg.is_file():
        return arg
    for cand in (arg / "SUMMARY.md", arg / "src" / "SUMMARY.md"):
        if cand.is_file():
            return cand
    raise FileNotFoundError(f"no SUMMARY.md found at or under {arg}")


def book_title(root: Path) -> str:
    # book.toml sits in the mdBook project root: the folder itself or its parent.
    for d in (root, root.parent):
        toml = d / "book.toml"
        if toml.is_file():
            try:
                data = tomllib.loads(toml.read_text(encoding="utf-8"))
                title = data.get("book", {}).get("title")
                if title:
                    return str(title)
            except (tomllib.TOMLDecodeError, OSError):
                pass
    return root.parent.name if root.name == "src" else root.name


def target_path(root: Path, target: str):
    t = target.strip()
    if t.startswith("<") and t.endswith(">"):
        t = t[1:-1]
    t = unquote(t.split("#", 1)[0])
    if not t or re.match(r"^[a-z]+://", t):
        return None
    return (root / t).resolve()


def convert(text: str, root: Path):
    out, stats = [], {
        "entries": 0, "stubs": 0, "parts": 0, "separators": 0,
        "bare_links": 0, "dropped_title": False,
    }
    targets = []          # (title, target string, resolved path or None)
    indents = set()
    in_fence = False
    seen_content = False  # any part/item/separator seen yet

    for raw in text.splitlines():
        line = raw.rstrip("\r")
        if FENCE.match(line):
            in_fence = not in_fence
            out.append(line)
            continue
        if in_fence:
            out.append(line)
            continue

        if not seen_content and re.match(r"^#\s+summary\s*$", line, re.I):
            stats["dropped_title"] = True
            continue

        if SEPARATOR.match(line):
            stats["separators"] += 1
            seen_content = True
            out.append(line)
            continue

        if PART.match(line):
            stats["parts"] += 1
            seen_content = True
            out.append(line)
            continue

        m = ITEM.match(line)
        if m:
            seen_content = True
            stats["entries"] += 1
            indent = m["indent"]
            if indent:
                indents.add(indent.replace("\t", "TAB"))
            lk = LINK.match(m["rest"])
            if lk and not lk["target"].strip():
                stats["stubs"] += 1
                out.append(f"{indent}{m['bullet']}{m['gap']}{lk['title']}")
            else:
                if lk:
                    targets.append((lk["title"], lk["target"], target_path(root, lk["target"])))
                out.append(line)
            continue

        b = BARE_LINK.match(line)
        if b:
            # mdBook prefix/suffix chapter: a link line outside any list.
            seen_content = True
            stats["bare_links"] += 1
            stats["entries"] += 1
            if not b["target"].strip():
                stats["stubs"] += 1
                out.append(f"- {b['title']}")
            else:
                targets.append((b["title"], b["target"], target_path(root, b["target"])))
                out.append(f"- {line.strip()}")
            continue

        out.append(line)

    # Trim blank lines at the start of the body.
    while out and not out[0].strip():
        out.pop(0)
    return out, stats, targets, indents


def report(root: Path, summary: Path, stats, targets, indents, dest):
    lines = [f"{summary}"]
    lines.append(
        f"  entries={stats['entries']} stubs={stats['stubs']} "
        f"parts={stats['parts']} separators={stats['separators']}"
        + (f" bare-link-lines-converted={stats['bare_links']}" if stats["bare_links"] else "")
    )
    if stats["dropped_title"]:
        lines.append("  dropped the '# Summary' title line")

    seen, dups = {}, []
    for title, target, resolved in targets:
        key = resolved if resolved else target
        if key in seen:
            dups.append(f"{title!r} -> {target}")
        seen[key] = True
    if dups:
        lines.append(f"  duplicate entries (kept): {len(dups)}")
        lines += [f"    {d}" for d in dups]

    missing = [(t, tg) for t, tg, r in targets if r is not None and not r.exists()]
    if missing:
        lines.append(f"  links to files that don't exist (will show as 'missing' stubs): {len(missing)}")
        lines += [f"    {t!r} -> {tg}" for t, tg in missing]

    linked = {r for _, _, r in targets if r is not None}
    orphans = sorted(
        p for p in root.rglob("*.md")
        if p.name not in ("SUMMARY.md", "BOOKSPACE.md") and p.resolve() not in linked
    )
    if orphans:
        lines.append(f"  pages no entry links to (will show under 'Unsorted'): {len(orphans)}")
        lines += [f"    {p.relative_to(root)}" for p in orphans]

    if len(indents) > 1:
        lines.append(f"  mixed indent widths in the source: {sorted(indents)} (nesting is kept as written)")
    lines.append(f"  -> {dest}" if dest else "  (dry run, nothing written)")
    return "\n".join(lines)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("books", nargs="+", type=Path)
    ap.add_argument("--dry-run", action="store_true", help="report only; write nothing")
    ap.add_argument("--force", action="store_true", help="overwrite an existing BOOKSPACE.md")
    ap.add_argument("--out", type=Path, help="write BOOKSPACE.md files into this folder (one subfolder per book)")
    args = ap.parse_args(argv)

    status = 0
    for book in args.books:
        try:
            summary = find_summary(book)
        except FileNotFoundError as e:
            print(f"error: {e}", file=sys.stderr)
            status = 1
            continue
        root = summary.parent
        body, stats, targets, indents = convert(summary.read_text(encoding="utf-8"), root)
        title = book_title(root)
        safe_title = title.replace('"', '\\"')
        content = f'---\nbookspaceVersion: 1\nbookspaceTitle: "{safe_title}"\n---\n\n' + "\n".join(body).rstrip("\n") + "\n"

        dest = None
        if not args.dry_run:
            if args.out:
                book_name = root.parent.name if root.name == "src" else root.name
                dest = args.out / book_name / "BOOKSPACE.md"
            else:
                dest = root / "BOOKSPACE.md"
            if dest.exists() and not args.force:
                print(f"error: {dest} exists (use --force to overwrite)", file=sys.stderr)
                status = 1
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(content, encoding="utf-8")
        print(report(root, summary, stats, targets, indents, dest))
    return status


if __name__ == "__main__":
    sys.exit(main())
