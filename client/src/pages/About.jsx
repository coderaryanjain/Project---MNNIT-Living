import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { Verified } from '../components/Person.jsx';
import { TagWall } from '../components/TagWall.jsx';
import { useTitle } from '../lib/title.js';
import './About.css';

export default function About() {
  useTitle('About');
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="about">
      <TagWall />
      <div className="wrap about-words">
        <h1 className="title">Buying and selling at MNNIT, without the group chats</h1>
        <section>
          <p>
            Every year people leave with cycles, coolers and books they can’t take home, and new
            people arrive needing exactly those. MNNIT Living puts the two together.
          </p>
          <p>
            Put up a photo, a price and a place to meet. Someone writes to you here, you agree on a
            time, and they pay you when they have it in their hands. The site takes no money and
            handles no payments.
          </p>
          <p>
            The painted name on each photo is where to pick it up. It’s a meeting place, not where
            the seller lives.
          </p>
        </section>

        <section id="safety">
          <h2 className="subtitle">Staying safe</h2>
          <ul className="about-list">
            <li>Meet somewhere with people around: the canteen, the library, the main gate.</li>
            <li>Try it before you pay. Ride the cycle. Switch the kettle on.</li>
            <li>Don’t pay in advance, and never scan a code or share an OTP to receive money.</li>
            <li>Keep your room number and phone number to yourself until you trust someone.</li>
            <li>Take a friend if you’re unsure, and leave if something feels off.</li>
            <li>
              Report anything wrong. There’s a button on every listing, on every person’s page and
              in every chat.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="subtitle">What “Verified student” means</h2>
          <p>
            That person confirmed an @mnnit.ac.in address. In chats and lists their name has just
            the mark behind it:
            <Verified />. It says who they are, not how good the cycle is.
          </p>
        </section>

        <section>
          <h2 className="subtitle">Who made it</h2>
          <p>
            <a href="https://linkedin.com/in/aryansanjeevjain/" rel="noopener" target="_blank">
              Aryan
            </a>{' '}
            and Devansh, starting as a student project in 2023. It isn’t an official MNNIT site, and
            the institute doesn’t run it.
          </p>
          <p>
            Something broken or missing? <Link to="/feedback">Tell us</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
