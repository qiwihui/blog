#!/usr/bin/env python3
"""Sync GitHub issues into frontmatter-enriched Markdown blog posts.

- Reads all issues from a repo (paginated)
- Skips pull requests and issues labeled TODO (configurable)
- Aborts with non-zero status if zero posts are returned (prevents destructive wipes)
- Writes files to src/blogs/qiwihui-blog-<issue_number>.md with YAML frontmatter
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from typing import Dict, Iterable, List

import requests

DEFAULT_REPO = "qiwihui/blog"
DEFAULT_OUTPUT_DIR = Path("src/blogs")


def github_headers(token: str | None) -> Dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_all_issues(repo: str, token: str | None) -> List[Dict]:
    """Fetch all issues from GitHub (includes PRs from /issues endpoint)."""
    all_issues: List[Dict] = []
    page = 1
    per_page = 100

    while True:
        url = f"https://api.github.com/repos/{repo}/issues"
        resp = requests.get(
            url,
            params={
                "state": "all",
                "per_page": per_page,
                "page": page,
                "sort": "created",
                "direction": "asc",
            },
            headers=github_headers(token),
            timeout=30,
        )
        resp.raise_for_status()
        chunk = resp.json()
        if not chunk:
            break

        all_issues.extend(chunk)
        if len(chunk) < per_page:
            break
        page += 1

    return all_issues


def labels_of(issue: Dict) -> List[str]:
    return [l.get("name", "").strip() for l in issue.get("labels", []) if l.get("name")]


def yaml_escape(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def extract_description(body: str, title: str) -> str:
    stripped_blocks: List[str] = []
    for raw_para in re.split(r"\r?\n\s*\r?\n", body):
        para = raw_para.strip()
        if not para or para.startswith("#") or para.startswith("<!--") or para.startswith("```"):
            continue
        cleaned = re.sub(r"<!--.*?-->", " ", para, flags=re.S)
        cleaned = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", cleaned)
        cleaned = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", cleaned)
        cleaned = re.sub(r"<[^>]+>", " ", cleaned)
        cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
        cleaned = re.sub(r"[#*_~>]+", " ", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        if len(cleaned) >= 12:
            stripped_blocks.append(cleaned)
        if len(" ".join(stripped_blocks)) >= 120:
            break

    desc = " ".join(stripped_blocks).strip()
    if len(desc) < 20:
        return title
    if len(desc) > 155:
        return desc[:152].rstrip(" ，,。.;；:：") + "..."
    return desc


def issue_markdown(issue: Dict) -> str:
    title = (issue.get("title") or "").strip()
    body = (issue.get("body") or "").strip()
    number = issue["number"]
    created = (issue.get("created_at") or "")[:10] or "1970-01-01"
    updated = (issue.get("updated_at") or "")[:10] or created
    tags = [t for t in labels_of(issue) if t not in ("blog", "TODO")]
    category = "生活" if any(t in ("生活", "观点", "总结", "随笔", "旅行") for t in tags) else "技术"
    if not tags:
        tags = [category]

    desc = extract_description(body, title)
    frontmatter = [
        "---",
        f"title: {yaml_escape(title)}",
        f"date: {created}",
        f"updated: {updated}",
        f"category: {yaml_escape(category)}",
        "tags:",
        *[f"  - {yaml_escape(tag)}" for tag in tags],
        f"issue: {number}",
        f"description: {yaml_escape(desc)}",
        "---",
        "",
    ]
    return "\n".join(frontmatter) + body + "\n"


def filter_blog_issues(issues: Iterable[Dict], skip_label: str) -> List[Dict]:
    return [
        i
        for i in issues
        if "pull_request" not in i and skip_label not in labels_of(i)
    ]


def write_issue_files(issues: Iterable[Dict], output_dir: Path, dry_run: bool = False) -> int:
    issue_list = list(issues)
    if not issue_list:
        raise RuntimeError("Refusing to sync: 0 eligible issues returned from GitHub API.")

    if not dry_run:
        output_dir.mkdir(parents=True, exist_ok=True)
        for issue in issue_list:
            number = issue["number"]
            file_path = output_dir / f"qiwihui-blog-{number}.md"
            file_path.write_text(issue_markdown(issue), encoding="utf-8")
    return len(issue_list)


def main() -> int:
    parser = argparse.ArgumentParser(description="Export GitHub issues to frontmatter Markdown posts")
    parser.add_argument("--repo", default=os.getenv("GITHUB_REPOSITORY", DEFAULT_REPO), help="owner/repo")
    parser.add_argument("--token", default=os.getenv("GITHUB_TOKEN", ""), help="GitHub token")
    parser.add_argument("--skip-label", default="TODO", help="Label name to skip")
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIR), help="Output directory for markdown files")
    parser.add_argument("--dry-run", action="store_true", help="Validate and count without writing files")
    args = parser.parse_args()

    issues = fetch_all_issues(args.repo, args.token or None)
    filtered = filter_blog_issues(issues, args.skip_label)
    count = write_issue_files(filtered, Path(args.output_dir), dry_run=args.dry_run)
    print(f"Synced {count} issues into {args.output_dir}{' (dry-run)' if args.dry_run else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
