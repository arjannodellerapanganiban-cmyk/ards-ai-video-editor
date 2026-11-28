---
name: veo-3-1-lite
description: Generate short AI video clips (with audio) using Google's Veo 3.1 Lite model through the Gemini API. Use when the user asks for "Veo", "Veo 3.1 Lite", "veo lite", or wants new B-roll or scenes generated (for example a car driving along a coast, a beach, a city street), either from a text prompt or by animating a still image. Produces 4–8 s clips in 16:9 or 9:16 that can be cut into montages with FFmpeg.
---

# Veo 3.1 Lite video generation

Veo 3.1 Lite (`veo-3.1-lite-generate-preview`, Gemini API) is Google's low-cost, fast Veo model. It
turns a text prompt, optionally with a starting image, into a short clip with generated audio.
Lite does **not** support 4K output or video extension.

## Requirements

- **API key.** A Gemini API key from Google AI Studio. Never paste it into chat, code, logs or git.
  - In a Claude Code cloud session, ask for it with the `request_credential` tool for host
    `generativelanguage.googleapis.com`, with header `x-goog-api-key` and no prefix. The proxy then
    injects it, and the script can run with `GEMINI_API_KEY=proxy`.
  - Locally, export `GEMINI_API_KEY` in your shell.
- **Network.** `generativelanguage.googleapis.com` must be reachable. Saving the credential through
  `request_credential` allows that host.
- **Cost.** Every call is billed by Google per second of generated video. Confirm with the user before
  generating more than a few clips, and say how many clips and seconds you are about to generate.

## Generating a clip

```bash
python3 .claude/skills/veo-3-1-lite/scripts/veo.py \
  --prompt "Cinematic tracking shot of a silver Toyota Vios sedan driving along a palm-lined coastal highway, turquoise sea on the right, bright midday sun, smooth gimbal motion" \
  --aspect 9:16 --duration 8 --resolution 720p \
  --out storage/exports/veo/vios_coast_01.mp4
```

Animate a still image (image-to-video). The image becomes the first frame:

```bash
python3 .claude/skills/veo-3-1-lite/scripts/veo.py \
  --image path/to/car_photo.jpg \
  --prompt "The car slowly drives forward toward the camera, gentle camera push-in, warm afternoon light" \
  --aspect 9:16 --duration 6 --out storage/exports/veo/car_anim.mp4
```

Options:

| Flag           | Values                           | Notes                                                                                     |
| -------------- | -------------------------------- | ----------------------------------------------------------------------------------------- |
| `--prompt`     | text (required)                  | Keep it under about 1,000 tokens. Describe subject, action, setting, camera and lighting. |
| `--image`      | jpg/png path                     | Optional first frame (image-to-video).                                                    |
| `--negative`   | text                             | Things to avoid, e.g. "text overlays, logos, distorted wheels".                           |
| `--aspect`     | `16:9`, `9:16`                   | Use `9:16` for Reels and TikTok.                                                          |
| `--duration`   | `4`, `6`, `8`                    | Seconds.                                                                                  |
| `--resolution` | `720p`, `1080p`                  | 1080p may require an 8 s duration.                                                        |
| `--person`     | e.g. `allow_adult`, `dont_allow` | Optional `personGeneration` setting. Omitted by default.                                  |
| `--seed`       | integer                          | Optional, for more repeatable results.                                                    |
| `--model`      | model ID                         | Defaults to `veo-3.1-lite-generate-preview`.                                              |

The script submits the job, polls every 10 s (generation usually takes 1–3 minutes), downloads the MP4
and prints its path. If the API rejects a parameter, it prints the API's error message unchanged.
Adjust the flags to match and retry once.

## Prompting tips for marketing clips

- Name the exact vehicle, colour and body type ("silver Toyota Vios sedan"). Veo cannot reproduce a
  specific real car's plate number or the client's own unit, so use generated clips as **B-roll and
  scene-setting**, and use real footage of the actual vehicle for the hero shots.
- Specify camera language: "tracking shot", "low angle", "drone aerial", "slow push-in", "handheld".
- Ask for no on-screen text or logos. Add titles, captions and branding afterwards with FFmpeg or ASS
  subtitles so they stay sharp and on-brand.
- Generated audio is usually replaced by the edit's music and narration. Strip it with `-an` when
  cutting.

## Rules

- Keep generated videos out of git. Write them under `storage/exports/` (git-ignored) or the scratchpad.
- Do not send confidential client footage or photos to the API without the user's permission. A
  still used with `--image` is uploaded to Google.
- Tell the user which clips were AI-generated. Meta and TikTok may require an AI-content label on
  realistic generated video in ads.
