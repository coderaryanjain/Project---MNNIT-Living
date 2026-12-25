<p align="center">
  <a href="https://mnnit-living.onrender.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
      <img src="docs/logo.svg" width="314" alt="MNNIT Living">
    </picture>
  </a>
</p>

<p align="center">
  A website where students at MNNIT Allahabad buy and sell used things.<br>
  <a href="https://mnnit-living.onrender.com"><b>mnnit-living.onrender.com</b></a>
</p>

<p align="center">
  <a href="https://mnnit-living.onrender.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/home-dark.webp">
      <img src="docs/home.webp" alt="The front page. The headline is a cooler for ₹3,800 at Malaviya, and below it are two cycles, a kettle, a guitar and a fan.">
    </picture>
  </a>
</p>

MNNIT is an engineering college in Allahabad, India. Every year, students who are leaving have a
cycle, a cooler and a pile of books they can't take home, and new students need the same things. The
site is free, and you pay the seller in person when you meet.

## What you can do

- Look around or search, even without joining. The name on each photo is the hostel where you pick
  it up.
- Chat with the seller, ask for a closer photo and make an offer. Once they accept, it's reserved
  for you.
- Ask for what you can't find. It goes on the wanted board, and you get an email when someone is
  selling one.
- Sell your own things. Add a photo, say what it is and what it costs, and pick a hostel to meet at.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/listing-dark.webp">
    <img src="docs/listing.webp" width="272" alt="A mountain bike for ₹6,500 at Patel, with a button to message the seller.">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/chat-dark.webp">
    <img src="docs/chat.webp" width="272" alt="The chat about it. The seller sent a photo of the front wheel, took an offer of ₹5,800, and they've agreed on a time to meet.">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wanted-dark.webp">
    <img src="docs/wanted.webp" width="272" alt="The wanted board. Someone needs a badminton racket, someone else a textbook.">
  </picture>
</p>

The people and things in these pictures are made up.

## Good to know

- You can join with any email address or with Google. Other people never see your address, and the
  site doesn't ask for your phone number.
- A tick next to a name means that person has confirmed an @mnnit.ac.in address.
- After a sale you can review each other, and it shows on your profiles.
- You can print [a notice](docs/notice.webp) about what you're selling and put it up in your hostel.
  People tear off a strip with a QR code on it.
- You can add the site to your phone's home screen, and it opens like an app.
- Late at night it can take a minute to open, because it's on a free server that sleeps.

## Who made it

[Aryan](https://linkedin.com/in/aryansanjeevjain/) and Devansh made it. It began in 2023 as a
student project, and it isn't an official MNNIT site.

Is something broken or missing? [Tell us](https://mnnit-living.onrender.com/feedback).

## For developers

To run the site on your computer you need [Node](https://nodejs.org) 24 or newer.

```
git clone https://github.com/coderaryanjain/mnnit-living.git
cd mnnit-living
npm install
npm run dev
```

Then open http://localhost:3000. The first run downloads a database for itself. Emails are printed
in the terminal, so that's where your sign-up code will be.

The market starts empty. To fill it with made-up things, run this in a second terminal while the
site is up:

```
npm run samples:add
```

The made-up sellers never answer, so to try the chat, join twice, the second time in a private
window. `npm run samples:remove` takes the made-up things out again.

`npm test` runs the tests and needs Google Chrome.

Most of the code is in three folders:

- `client` is the site itself: React and plain CSS
- `server` is the API, the live chat and the emails: Express, MongoDB and Socket.IO
- `shared` has what both need. To change a hostel's name or colour, edit `shared/spots.js`

<details>
<summary>Putting it online</summary>
<br>

To put it on [Render](https://render.com), make a web service with these settings:

- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Health check path: `/healthz`

[.env.example](.env.example) lists the settings, with a line on what each one does. A real site
needs `MONGODB_URI`, `CLOUDINARY_URL`, `BREVO_API_KEY` and `MAIL_FROM`, and `APP_URL` if its address
isn't Render's own. Without `FEEDBACK_EMAIL` and `ADMIN_EMAILS` nobody hears about reports or can
act on them. Admins find them at `/admin`. The Google button shows up once `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` are filled in. Anywhere other than Render, set `NODE_ENV` to `production` as
well.

Render's free server falls asleep after 15 quiet minutes. With `KEEP_AWAKE=true` the site keeps
itself up from 6:30 in the morning until 2 at night in India, and
[a scheduled job](.github/workflows/morning.yml) wakes it in the morning. That file has our address
in it, so put in yours, and on a fork switch the job on in the Actions tab. GitHub switches it off
after 60 days without a commit, and then the first visitor of the day wakes the site instead.

The Privacy and Feedback pages say that Aryan runs the site, so put your own name there.

</details>

You're free to reuse the code, under the [MIT licence](LICENSE). The photos in the samples are free
to use too, and [this list](server/samples/photos/SOURCES.md) says where each one came from. The
fonts have their own licences, in [client/src/fonts](client/src/fonts).
