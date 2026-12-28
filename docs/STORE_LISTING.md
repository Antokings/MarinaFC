# Marina FC app: store listing and review answers (draft)

Copy these into Google Play Console and App Store Connect. Check every statement against the club before submitting.
Do not write any password in this file: the repository is public. Give the reviewers the test login in the "App access" /
"Sign-in information" box of each store.

## Basics
| | |
|---|---|
| App name | Marina FC |
| Package / bundle id | `com.marinafootballclub.app` |
| Category | Sports |
| Content rating | Everyone (no user-generated public content, no ads). Do **not** tick "made for kids": parents log in, children do not. |
| Support email | support@marinafootballclub.com |
| Privacy policy URL | https://www.marinafootballclub.com/privacy |
| Account deletion URL (Google Play asks for it) | https://www.marinafootballclub.com/delete-account |
| Website | https://www.marinafootballclub.com |

## Short description (max 80 characters)
Book the Marina FC turf and pickleball court, and follow your child's academy.

## Full description
Marina FC is a youth football club in Mugalivakkam, Chennai, with a floodlit football turf, a pickleball court and a football academy for ages 5 to 18.

With the Marina FC app you can:
- Book the football turf or the pickleball court, see live availability and pay the advance online (UPI, cards, net banking).
- See, reschedule or cancel your bookings, and pay the balance online.
- Academy parents: see your child's photos and progress reports, and pay the monthly fees.
- Read about the academy, the coaches, facilities and offers, and contact the club.

Your account can be deleted at any time from inside the app.

## Keywords (App Store)
football, turf, pickleball, booking, academy, Chennai, kids football, sports, Marina FC

## Notes for the reviewers
- The app is a native shell around the club's booking and parent portal. Payments open Razorpay in the phone's browser and return to the app.
- Test login for booking: provide the test email and password in the sign-in information box.
- Booking is currently limited to test logins while online booking is being switched on; other users see links to the booking apps. (Remove this note once `contact.bookingMode` is set to 'website'.)
- Parents' area: needs a parent account linked to a child. Provide a parent test login if the reviewers need to see it.
- Account deletion: My bookings (bottom of the page) or Parent portal, "Delete my account".

## Google Play: Data safety answers
| Data | Collected | Shared | Why | Optional |
|---|---|---|---|---|
| Name | Yes | No | Account, bookings | No |
| Email address | Yes | No | Account, booking receipts | No |
| Phone number | Yes | No | Bookings, the club contacting you | No |
| Photos | Yes (parents see photos of their own child, uploaded by coaches) | No | Academy photos | n/a |
| Purchase history | Yes (bookings, fee invoices) | No | Service | No |
| Payment info | **No**: card/UPI details are entered on Razorpay's page and never reach the club's servers | | | |
| Location, contacts, files, health | No | | | |

- Data encrypted in transit: **Yes**.
- Users can request data deletion: **Yes** (in the app and at the URL above).
- Data is shared with Razorpay (payment processor) and with the club's service providers only to run the service; declare payment processing as a "service provider" use, not sale.

## Apple: App Privacy labels
Data linked to the user: Contact info (name, email, phone), Purchases (booking and fee history), User content (photos of the user's own child, viewed only). Used for: App functionality. Not used for tracking. No third-party advertising.

## Screenshots to prepare
Phone 6.7" and 6.1" (Apple) and phone (Google): Home, Book (sport and time), Payment page, My bookings, Parent portal home, Photos.
Google also needs a 512×512 icon and a 1024×500 feature graphic. Use the club's original 1024×1024 logo for the icon.

## Before you press Submit
- Delete-account works in the live database (migration 037).
- Resend key added, so reset and sign-up emails come from Marina FC.
- Payment page address in `src/config/app.ts` points at the live website.
- Upload key created and the release bundle signed (see MOBILE_APP.md).
- Apple: push notifications or another real app feature added (guideline 4.2).
