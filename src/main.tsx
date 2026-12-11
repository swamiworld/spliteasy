import { createRoot } from 'react-dom/client';
import App from './App';
import { APP } from './appConfig';
import './styles.css';

// After the move to the new address, send visitors of the old GitHub Pages site there (keeping invite links).
if (APP.canonicalOrigin && location.hostname.endsWith('github.io')) {
  location.replace(`${APP.canonicalOrigin}/${location.hash}`);
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}
