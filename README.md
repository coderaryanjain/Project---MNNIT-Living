# MNNIT Living

A site for buying and selling used things on the MNNIT Allahabad campus. Every year people leave
with cycles, coolers and books they can't take home, and new people arrive needing exactly those.

It's live at https://mnnit-living.onrender.com. The free server sleeps at night, so a very early visit
can take a minute.

![The home page, with a cycle for sale in the headline](docs/home.jpg)

Every listing carries a painted tag for the place you pick it up, the way people paint their hostel
on trunks and buckets. You message the seller, agree on a price, meet and pay in person. The site
takes no money.

- Search with suggestions while you type, and filters for price, condition and pickup spot
- Photos that open full screen, so you can zoom in and look for the scratches
- Live chat, with photos and offers. Accepting an offer reserves the thing for that person
- A wanted board for things nobody has put up yet. You get an email when one turns up
- Join with an email address or with Google. A confirmed @mnnit.ac.in address gets a "Verified
  student" badge
- After a sale, both people can say how it went, and it shows on their profiles
- An A4 notice for the wall, with a QR code on every tear-off strip
- Dark mode, and an icon for your home screen

![A chat with a close-up of the front brake and an offer to answer](docs/chat.jpg)

## Run it

You need [Node](https://nodejs.org) 24 or newer.

```
npm install
npm run dev
```

Then open http://localhost:3000. There is nothing to set up. It starts its own MongoDB (the first
run downloads it), keeps everything in `.data`, and prints emails in the terminal, so that's where
your sign-up code will be.

An empty market is a bit sad, so with the site running you can add some samples, and take them out
again. That removes only the samples.

```
npm run samples:add
npm run samples:remove
```

## Settings

All of them are in [.env.example](.env.example), with a line on what each one does. A real site
needs `APP_URL`, `MONGODB_URI`, `CLOUDINARY_URL`, `BREVO_API_KEY` and `MAIL_FROM`. Without
`FEEDBACK_EMAIL` and `ADMIN_EMAILS` nobody hears about reports or can act on them. Admins find the
reports at `/admin`, with a few numbers on how the site is doing and a list of what people searched
for in vain. The Google button only shows once `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are
filled in.

On [Render](https://render.com), use these:

|               |                                         |
| ------------- | --------------------------------------- |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start`                             |
| Health check  | `/healthz`                              |

Its free server falls asleep when nobody visits. `KEEP_AWAKE=true` keeps it up in the daytime, and
[a scheduled workflow](.github/workflows/morning.yml) wakes it in the morning. GitHub switches that
off after 60 days without a commit, and then the first visitor of the day wakes it instead.

## Tests

```
npm test
npm run lint
```

The tests run against a real MongoDB, and in Google Chrome for everything you can click.

## Finding your way around

- `client` is the site itself: React and plain CSS
- `server` is the API, the live chat and the emails: Express, MongoDB and Socket.IO
- `shared` has what both need. To change a hostel's name or colour, edit `shared/spots.js`

## Who made it

[Aryan](https://linkedin.com/in/aryansanjeevjain/) and Devansh. This is not an official MNNIT
site.

The sample photos are free to use, and [this list](server/samples/photos/SOURCES.md) says where each
one came from. The fonts are Anek Latin and Stick No Bills, with a few letters of Google Sans on
Google's button, all under the Open Font License.
