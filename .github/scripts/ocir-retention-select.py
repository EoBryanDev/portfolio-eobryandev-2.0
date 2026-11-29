#!/usr/bin/env python3
"""Keep-set selection for ocir-retention.yml (EOB-331, ADR 0014 decision 7). Pure logic, no network.

  digest  <repo> <kustomization-file>        prints the digest of the images[] entry whose name or
                                             newName is <repo> or ends in /<repo>; exit 3 if absent/invalid
  select  <images.json> <keep-newest> <deployed> [<previous>]
                                             prints a JSON plan; exit 4 (fail closed) when the deployed
                                             digest is missing/invalid or the keep-set would be empty

images.json is the output of `oci artifacts container image list --all` ({"data":{"items":[...]}}
or a bare item list). Items are grouped by digest (one digest may carry several tags); the unit of
deletion is the item id. A digest is kept if it is among the N newest (time-created) distinct digests
or equals the deployed/previous digest. A repo with zero images is skipped (no error even without a
deployed digest); a repo WITH images and no valid deployed digest aborts (exit 4). There is no age/pull-based rule, by design.
"""
import json
import re
import sys

DIGEST = re.compile(r"^sha256:[0-9a-f]{64}$")


def parse_images(text):
    """Minimal parser for kustomization images[] entries: returns a list of dicts."""
    entries, cur, in_images = [], None, False
    for raw in text.splitlines():
        line = raw.split(" #")[0].rstrip() if not raw.lstrip().startswith("#") else ""
        if not line.strip():
            continue
        if re.match(r"^images:\s*$", line):
            in_images, cur = True, None
            continue
        if in_images and re.match(r"^\S", line) and not line.startswith("-"):
            in_images = False
        if not in_images:
            continue
        m = re.match(r"^\s*-\s+(\w+):\s*(.*)$", line)
        if m:
            cur = {m.group(1): m.group(2).strip().strip("'\"")}
            entries.append(cur)
            continue
        m = re.match(r"^\s+(\w+):\s*(.*)$", line)
        if m and cur is not None:
            cur[m.group(1)] = m.group(2).strip().strip("'\"")
    return entries


def digest_for(repo, text):
    for e in parse_images(text):
        names = [e.get("name", ""), e.get("newName", "")]
        if any(n == repo or n.endswith("/" + repo) for n in names):
            d = e.get("digest", "")
            return d if DIGEST.match(d) else None
    return None


def select(items, keep_newest, deployed, previous=None):
    if not items:  # nothing in the registry: nothing to delete, never an error (never deployed yet)
        return {"keep": [], "delete": [], "skipped": True, "deployed_in_registry": False, "previous_in_registry": False}
    if not deployed or not DIGEST.match(deployed):
        raise SystemExit("deployed digest missing or invalid: refusing to select")
    protected = {deployed}
    if previous:
        if not DIGEST.match(previous):
            raise SystemExit("previous digest invalid: refusing to select")
        protected.add(previous)
    by_digest = {}
    for it in items:
        by_digest.setdefault(it["digest"], []).append(it)
    newest_first = sorted(by_digest, key=lambda d: max(i.get("time-created", "") for i in by_digest[d]), reverse=True)
    keep = set(newest_first[:keep_newest]) | (protected & set(by_digest))
    if by_digest and not keep:
        raise SystemExit("empty keep-set for a repo that has images: refusing to select")
    delete = [i for d in newest_first if d not in keep for i in by_digest[d]]
    return {
        "keep": [{"digest": d, "ids": [i["id"] for i in by_digest[d]],
                  "tags": sorted({i.get("version", "") for i in by_digest[d]} - {""}),
                  "reason": ",".join(r for r, ok in (("deployed", d == deployed), ("previous", d == previous),
                                                      ("newest", d in newest_first[:keep_newest])) if ok)}
                 for d in newest_first if d in keep],
        "delete": [{"id": i["id"], "digest": i["digest"], "tag": i.get("version", ""),
                    "time-created": i.get("time-created", "")} for i in delete],
        "skipped": False,
        "deployed_in_registry": deployed in by_digest,
        "previous_in_registry": bool(previous) and previous in by_digest,
    }


def main(argv):
    if len(argv) >= 4 and argv[1] == "digest":
        d = digest_for(argv[2], open(argv[3]).read())
        if not d:
            print("no valid digest for " + argv[2], file=sys.stderr)
            return 3
        print(d)
        return 0
    if len(argv) >= 5 and argv[1] == "select":
        data = json.load(open(argv[2]))
        items = data["data"]["items"] if isinstance(data, dict) and "items" in data.get("data", {}) else data
        items = [i for i in items if i.get("lifecycle-state", "AVAILABLE") == "AVAILABLE"]
        try:
            plan = select(items, int(argv[3]), argv[4], argv[5] if len(argv) > 5 and argv[5] else None)
        except SystemExit as e:
            print(e, file=sys.stderr)
            return 4
        json.dump(plan, sys.stdout, indent=1)
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
