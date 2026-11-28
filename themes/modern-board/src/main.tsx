import { render } from 'preact';
import './styles/tokens.css';
import './styles/overlays.css';
import './styles/workbench.css';
import './styles/tier3.css';
import { bootstrapNodeSeekTheme } from '@ns-shared/bootstrap/prepaint';
import { configureStorageNamespace, loadSettings, saveSettings } from '@ns-shared/services/storage';
import { App } from './App';

configureStorageNamespace('ns_board');

bootstrapNodeSeekTheme({
  classPrefix: 'ns-board',
  mountId: 'ns-board-mount',
  lightBg: '#f9fafb',
  darkBg: '#111317',
  menuToggleLabel: '切换 NodeSeek Studio / 原版 NodeSeek',
  loadSettings,
  saveSettings,
  mountApp: (host) => render(<App />, host),
});
