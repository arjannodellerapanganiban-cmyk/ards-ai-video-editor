#!/usr/bin/env python3
"""Generate a video clip with Veo 3.1 Lite through the Gemini API (REST, standard library only).

The API key is read from the GEMINI_API_KEY environment variable and is never printed.
In a Claude Code cloud session where the key is injected by the network proxy, set
GEMINI_API_KEY to any placeholder (for example "proxy").
"""
import argparse
import base64
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request

API = "https://generativelanguage.googleapis.com/v1beta"
DEFAULT_MODEL = "veo-3.1-lite-generate-preview"


def request(method, url, key, body=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("x-goog-api-key", key)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:  # follows redirects
            payload = resp.read()
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")
        sys.exit(f"API error {e.code} for {method} {url.split('?')[0]}:\n{detail}")
    except urllib.error.URLError as e:
        sys.exit(f"Network error reaching {url.split('/')[2]}: {e.reason}")
    return payload if raw else json.loads(payload or b"{}")


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--prompt", required=True)
    p.add_argument("--out", required=True, help="output .mp4 path")
    p.add_argument("--image", help="optional first-frame image (jpg/png)")
    p.add_argument("--negative", help="negative prompt")
    p.add_argument("--aspect", default="16:9", choices=["16:9", "9:16"])
    p.add_argument("--duration", type=int, default=8, choices=[4, 6, 8])
    p.add_argument("--resolution", default="720p", choices=["720p", "1080p"])
    p.add_argument("--person", help="personGeneration value, e.g. allow_adult")
    p.add_argument("--seed", type=int)
    p.add_argument("--model", default=DEFAULT_MODEL)
    p.add_argument("--poll", type=int, default=10, help="seconds between status checks")
    p.add_argument("--timeout", type=int, default=900, help="give up after this many seconds")
    a = p.parse_args()

    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit("GEMINI_API_KEY is not set (use any placeholder if the proxy injects the key).")

    instance = {"prompt": a.prompt}
    if a.image:
        mime = mimetypes.guess_type(a.image)[0] or "image/png"
        with open(a.image, "rb") as f:
            instance["image"] = {"bytesBase64Encoded": base64.b64encode(f.read()).decode(), "mimeType": mime}
    params = {"aspectRatio": a.aspect, "durationSeconds": a.duration, "resolution": a.resolution}
    if a.negative:
        params["negativePrompt"] = a.negative
    if a.person:
        params["personGeneration"] = a.person
    if a.seed is not None:
        params["seed"] = a.seed

    op = request("POST", f"{API}/models/{a.model}:predictLongRunning", key,
                 {"instances": [instance], "parameters": params})
    name = op.get("name")
    if not name:
        sys.exit(f"Unexpected response (no operation name): {json.dumps(op)[:800]}")
    print(f"Submitted {a.model}: {a.duration}s {a.aspect} {a.resolution}. Operation {name}", flush=True)

    start = time.time()
    while not op.get("done"):
        if time.time() - start > a.timeout:
            sys.exit(f"Timed out after {a.timeout}s. Operation {name} may still finish; poll it later.")
        time.sleep(a.poll)
        op = request("GET", f"{API}/{name}", key)
        print(f"  waiting... {int(time.time() - start)}s", flush=True)

    if "error" in op:
        sys.exit(f"Generation failed: {json.dumps(op['error'])}")
    resp = op.get("response", {})
    samples = resp.get("generateVideoResponse", {}).get("generatedSamples") or resp.get("generatedVideos") or []
    if not samples:
        sys.exit("No video returned (the prompt may have been blocked by safety filters):\n"
                 + json.dumps(resp)[:1500])
    video = samples[0].get("video", {})
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    if video.get("uri"):
        data = request("GET", video["uri"], key, raw=True)
    elif video.get("bytesBase64Encoded") or video.get("videoBytes"):
        data = base64.b64decode(video.get("bytesBase64Encoded") or video.get("videoBytes"))
    else:
        sys.exit(f"Video entry has no uri or bytes: {json.dumps(video)[:500]}")
    with open(a.out, "wb") as f:
        f.write(data)
    print(f"Saved {a.out} ({len(data) / 1e6:.1f} MB) in {int(time.time() - start)}s")


if __name__ == "__main__":
    main()
