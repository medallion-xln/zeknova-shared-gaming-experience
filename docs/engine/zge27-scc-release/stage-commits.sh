#!/usr/bin/env bash
# ZGE-27-SCC staging helper. DRY RUN by default; never pushes, merges or deploys.
#
#   bash docs/engine/zge27-scc-release/stage-commits.sh            # verify only
#   ZGE27_SCC_AUTHORIZED=1 bash .../stage-commits.sh --commit      # create the commit series
#
# Prerequisite: HEAD must already contain the ZGE-19..26 / ZGE-27-CR work with the
# pre-milestone (L0) versions of the shared files recorded in STAGED_FILE_MANIFEST.json
# (copies in artifacts/zge27/scc-release/snapshots/L0). The script checks this and stops
# otherwise. It never uses `git add .` and never touches files outside the manifest.
set -euo pipefail
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
REL="$ROOT/docs/engine/zge27-scc-release"
MANIFEST="$REL/STAGED_FILE_MANIFEST.json"
COMMIT=0; [[ "${1:-}" == "--commit" ]] && COMMIT=1

if ! git -C "$ROOT" diff --cached --quiet; then echo "Index is not clean; refusing to stage." >&2; exit 2; fi

python3 - "$ROOT" "$MANIFEST" <<'PY'
import hashlib, json, subprocess, sys
root, manifest = sys.argv[1], json.load(open(sys.argv[2]))
bad = []
for rel, want in manifest['sharedFilesL0'].items():
    blob = subprocess.run(['git', '-C', root, 'show', f'HEAD:{rel}'], capture_output=True)
    if blob.returncode or hashlib.sha256(blob.stdout).hexdigest() != want:
        bad.append(rel)
if bad:
    print('PREREQUISITE MISSING: HEAD does not hold the pre-milestone (L0) versions of:')
    for rel in bad: print('  ' + rel)
    print('Commit the ZGE-19..26 / ZGE-27-CR work first, using the L0 snapshots for these files.')
    sys.exit(3)
print('Prerequisite satisfied: HEAD holds L0 for all', len(manifest['sharedFilesL0']), 'shared files.')
PY

python3 - "$MANIFEST" <<'PY' > "$REL/.plan"
import json, sys
m = json.load(open(sys.argv[1]))
for c in m['commits']:
    bins = [p for p, b in m['binaries'].items() if b['commit'] == c['id']]
    print('\t'.join([c['patch'], c['subject'], ' '.join(bins)]))
PY

while IFS=$'\t' read -r patch subject bins; do
  echo "== $subject"
  git -C "$ROOT" apply --check --cached "$REL/$patch"
  if [[ $COMMIT == 1 ]]; then
    [[ "${ZGE27_SCC_AUTHORIZED:-}" == "1" ]] || { echo "Set ZGE27_SCC_AUTHORIZED=1 to commit." >&2; exit 4; }
    git -C "$ROOT" apply --cached "$REL/$patch"
    # shellcheck disable=SC2086
    [[ -n "$bins" ]] && git -C "$ROOT" add -- $bins
    git -C "$ROOT" diff --cached --stat | tail -1
    git -C "$ROOT" commit -q -m "$subject" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  fi
done < "$REL/.plan"
rm -f "$REL/.plan"
[[ $COMMIT == 1 ]] && echo "Created the ZGE-27-SCC commits (not pushed)." || echo "Dry run complete; nothing staged."
