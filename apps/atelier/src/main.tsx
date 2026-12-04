import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { closePostizReturn } from './postiz-ui';
import { installRenderPage } from './render-page';

// /?rendu=1 : page de rendu seul, ouverte par le serveur (Claude, via MCP) ; pas d'atelier
if (new URLSearchParams(location.search).has('rendu')) installRenderPage();
else {
  closePostizReturn();
  createRoot(document.getElementById('root')!).render(<App />);
}
