import { say } from '../lib/toast.js';
import { Icon } from './Icon.jsx';

export function ShareButton({ title }) {
  const share = async () => {
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(url);
        say('Link copied.');
      }
    } catch (error) {
      if (error.name !== 'AbortError')
        say('That didn’t work. Copy the address from the top instead.');
    }
  };
  return (
    <button type="button" className="plain" onClick={share}>
      <Icon name="share" size={20} />
      Share
    </button>
  );
}
