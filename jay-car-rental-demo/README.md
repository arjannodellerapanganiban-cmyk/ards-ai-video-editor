# J.A.Y Car Rental Services — Website Demo

Client demo by **ARDS Digital Marketing** for J.A.Y Car Rental Services (Bacolod City 6100).

Static site with no build step, no backend and no payments. Booking requests and dashboard changes are saved only in the visitor's own browser (`localStorage`).

## Pages
- `index.html`: the public site. It has a hero, about section, fleet (with filter and details modal), how-to-book steps, rental requirements, a 3-step booking request with an availability calendar, recent rentals, reviews, FAQ and contact.
- `admin.html`: an owner dashboard preview with overview KPIs, the booking request list (status changes and a release checklist), a reservation timeline, and vehicle management (rates and blocked dates). It uses sample data and has **no login**, so it's for demo only.

## Run locally
```bash
cd jay-car-rental-demo && python3 -m http.server 8080
```
Then open http://localhost:8080.

## Deploy (Netlify)
- **Drag & drop:** go to https://app.netlify.com/drop and drop the `jay-car-rental-demo` folder (or the zip).
- **Git:** create a new site from this repo, set Base directory to `jay-car-rental-demo` and leave the build command empty. `netlify.toml` sets publish to `.`.

`noindex` headers keep the demo out of search engines.

## Photos still needed (drop into `assets/img/`)
Until these files exist, the site shows a branded placeholder:

| File | Used for |
|---|---|
| `mirage.jpg` | Mitsubishi Mirage fleet card |
| `strada.jpg` | Mitsubishi Strada fleet card |
| `thank-you.jpg` | "Thank you" banner (1672×941) |

## Business details still to confirm
These are marked "To be confirmed" or "Ask for rate" on the site:
- Rates
- Security deposit amount
- Specs: seats, transmission, fuel
- Official meet-up address and hours
- Facebook page URL
- Payment methods
- Whether self-drive and/or with-driver rentals are offered
- Out-of-town policy
- Late-return and fuel policy
