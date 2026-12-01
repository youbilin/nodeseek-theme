import { render } from 'preact';
import './styles/tokens.css';
import './styles/overlays.css';
import './styles/workbench.css';
import './styles/tier3.css';
import { mountNodeSeekTheme } from '@ns-shared/theme/boot';
import manifest from '../theme.json';
import { App } from './App';

mountNodeSeekTheme(manifest, {
  mountApp: (host) => render(<App />, host),
});
