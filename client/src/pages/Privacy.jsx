import { Link } from 'react-router';
import { useTitle } from '../lib/title.js';
import './About.css';

export default function Privacy() {
  useTitle('Privacy');
  return (
    <div className="about">
      <div className="wrap about-words">
        <h1 className="title">What we keep, and who sees it</h1>
        <section>
          <h2 className="subtitle">What everyone sees</h2>
          <p>
            Your name, the month you joined, and your course and year if you fill them in. The
            “Verified student” badge, but not the address behind it. The day you leave, if you set
            one. Your listings with their photos, your wanted posts, and what people said about you
            after a sale. What you say about someone shows on their page, with your name.
          </p>
          <p>
            Phones hide the place and the time inside a photo. We take both out before anyone sees
            it.
          </p>
        </section>

        <section>
          <h2 className="subtitle">What they don’t</h2>
          <p>
            Your email addresses, your usual pickup spot, what you’ve saved and who you’ve blocked.
            If you have a password, we only keep a scrambled form of it that nobody can read.
          </p>
          <p>
            A chat is between the two of you, photos included. When you report something, whoever
            looks after the site sees it and that it was you, and nobody else does. Of a chat they
            only see the photo you reported.
          </p>
          <p>
            Aryan runs the site. As with any site, whoever runs it can get at what is stored there.
          </p>
        </section>

        <section>
          <h2 className="subtitle">Where it’s kept</h2>
          <ul className="about-list">
            <li>Render runs the server. It sees your network address, as every server does.</li>
            <li>MongoDB Atlas holds accounts, listings and chats.</li>
            <li>
              Cloudinary holds the photos. Your browser gets them straight from there, so it sees
              your network address too.
            </li>
            <li>Brevo sends our emails, so it sees your address and what they say.</li>
            <li>
              Google, only if you press its button, tells us your name and email address. We never
              see your Google password, and Google learns that you use this site.
            </li>
          </ul>
          <p>
            When you ask for a code, we keep a scrambled note of your network for a day, so that
            nobody can flood an inbox.
          </p>
        </section>

        <section>
          <h2 className="subtitle">In your browser</h2>
          <p>
            A cookie keeps you signed in for 30 days. Anything half-written stays in your browser
            until you send it or sign out. There are no ads, and nothing here follows you to other
            sites.
          </p>
          <p>
            Your last searches and the things you looked at are remembered by your browser and not
            by us. Signing out clears them, and so does the “Clear” button beside them.
          </p>
          <p>
            When a search finds nothing, we count the words for that day, so we know what people
            need. We don’t note who searched, and the counts go after 90 days.
          </p>
        </section>

        <section>
          <h2 className="subtitle">Deleting it</h2>
          <p>
            <Link to="/me/settings">Settings</Link> has a button for that at the bottom. Your
            details, listings, photos, wanted posts and saved things go at once. People you’ve
            talked to keep the chat, and what you said after a sale stays, both without your name.
          </p>
          <p>
            Reports and feedback you wrote stay too. Here they lose your name, but feedback is also
            emailed to us, with your address on it. Apart from that only bare counts are left, such
            as how many things were sold on a day.
          </p>
          <p>
            Anything unclear? <Link to="/feedback">Ask</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
