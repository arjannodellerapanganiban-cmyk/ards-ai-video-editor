# The Dumaguete Ice Cream — Website Preview

Premium one-page website built by **ARDS Digital Marketing** from the client's Canva site (icecreamdumaguete.my.canva.site). It is a static site with no build step and no backend.

**Reservation form:** checks that the date is at least 1 day ahead, as the client requires. It then builds a ready-to-send text message to 0917-272-9396, with copy and Facebook options. Nothing is stored or sent automatically.

## Run locally
```bash
python3 -m http.server 8095
```

## Still needed from the client
- Flavor names, menu and prices. The gallery shows the client's flavor photos without names.
- Delivery fees and coverage details beyond "Dumaguete and nearby areas"
- Opening hours, order minimums and payment methods
- A higher-resolution logo. The Canva logo is 332px and has a fake transparency checkerboard baked in.
- The Facebook page URL. The one used is the profile ID link from the Canva site.
