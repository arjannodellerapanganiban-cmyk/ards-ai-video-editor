# Cebu Premier Car Rental — Premium Booking Page (Demo)

Client demo by **ARDS Digital Marketing**. This is a static page with no build step. Fleet, listed daily/weekly/monthly rates, pick up & delivery fees, carwash fees and payment modes mirror https://cebupremier.com/booking/.

Booking requests are saved only in the visitor's browser (`localStorage`). Nothing is sent to the client and no payment is taken.

## Run locally
```bash
python3 -m http.server 8090
```

## Deploy
Netlify: drag this folder (or the zip) onto app.netlify.com/drop, or deploy it with base directory `cebu-premier-car-rental`.

## Sources
- **Rates, fleet, FAQs, services and photos (hero, about, why, CTA, logo):** cebupremier.com
- **Vehicle photos:** Wikimedia Commons, the same images cebupremier.com uses. Licence: CC BY-SA. A credit line is in the footer.
- **Phone, WhatsApp and address:** the client's Facebook page

## To confirm with the client
- **Hours:** the website says Mon–Sun 8AM–8PM, but Facebook says "Always open".
- **Location:** the website says "Cebu City, Philippines", but Facebook gives 631 Dad Cleland Ave., Looc, Lapu-Lapu City 6015.
- **Carwash fee:** it appears as a required field on their form, so it's included in every estimate.
- **Veloz and Pickup:** the website lists daily rates only.
- **Vehicle photos:** these are stock photos. They should be replaced with photos of the client's actual units.
