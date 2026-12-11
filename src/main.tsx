import { createRoot } from 'react-dom/client';
import App from './App';
import { APP } from './appConfig';
import './styles.css';

// Send visitors of the old addresses (GitHub Pages, and Firebase's own web.app / firebaseapp.com) to the
// main one, keeping invite links. Local development is left alone.
const OLD_HOSTS = /(\.github\.io|\.web\.app|\.firebaseapp\.com)$/;
if (APP.canonicalOrigin && OLD_HOSTS.test(location.hostname)) {
  location.replace(`${APP.canonicalOrigin}/${location.hash}`);
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}
