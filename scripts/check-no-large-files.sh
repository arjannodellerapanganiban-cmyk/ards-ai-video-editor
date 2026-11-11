#!/usr/bin/env bash
# Fails if any tracked file is a media file or larger than 5 MB.
# Protects against accidentally committing (possibly confidential) client footage.
set -euo pipefail
limit=$((5 * 1024 * 1024))
status=0
while IFS= read -r -d '' f; do
  case "${f,,}" in
    *.mp4|*.mov|*.m4v|*.mkv|*.webm|*.avi|*.mxf|*.m4a|*.wav|*.mp3)
      echo "Media file must not be committed: $f"; status=1 ;;
  esac
  if [ -f "$f" ] && [ "$(stat -c %s "$f")" -gt "$limit" ]; then
    echo "File larger than 5 MB must not be committed: $f"; status=1
  fi
done < <(git ls-files -z)
[ "$status" -eq 0 ] && echo "No media or oversized files tracked."
exit "$status"
