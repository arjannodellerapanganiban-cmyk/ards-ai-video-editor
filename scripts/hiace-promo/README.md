# N&N Toyota Hiace Commuter Deluxe promo

This recipe creates a 30-second vertical (1080x1920) promotional edit from the supplied raw Toyota Hiace footage. It uses FFmpeg through MoviePy, branded title overlays, a simple original synthesized instrumental bed, and a booking end card.

## Input

Place the raw clip at `TOYOTA HIACE COMMUTER DELUXE.mp4` or pass its path as the first argument.

## Requirements

- Python 3.11+
- MoviePy 2.x
- Pillow
- NumPy
- FFmpeg available on PATH

## Run

```bash
python scripts/hiace-promo/render_hiace_promo.py \
  "TOYOTA HIACE COMMUTER DELUXE.mp4" \
  "N-and-N-Toyota-Hiace-Promo-30s.mp4"
```

Output: 9:16 MP4, 1080x1920, 30 fps, approximately 30 seconds.

The script edits the supplied footage only; it does not upload the footage to GitHub. Replace contact details or booking URL in the script only after verifying the current business details.