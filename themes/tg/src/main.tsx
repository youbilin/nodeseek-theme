import { render } from 'preact';
import './styles/tokens.css';
import './styles/overlays.css';
import './styles/tg.css';
import './styles/tier3.css';
import { bootstrapNodeSeekTheme } from '@ns-shared/bootstrap/prepaint';
import { configureStorageNamespace, loadSettings, saveSettings } from '@ns-shared/services/storage';
import { App } from './App';

configureStorageNamespace('ns_tg');

bootstrapNodeSeekTheme({
  classPrefix: 'ns-tg',
  mountId: 'ns-tg-mount',
  lightBg: '#ffffff',
  darkBg: '#17212b',
  menuToggleLabel: '切换 NodeSeek TG / 原版 NodeSeek',
  loadSettings,
  saveSettings,
  mountApp: (host) => render(<App />, host),
});
