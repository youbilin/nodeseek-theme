import { render } from 'preact';
import './styles/tokens.css';
import './styles/overlays.css';
import './styles/board.css';
import './styles/tier3.css';
import { bootstrapNodeSeekTheme } from '@ns-shared/bootstrap/prepaint';
import { configureStorageNamespace, loadSettings, saveSettings } from '@ns-shared/services/storage';
import { App } from './App';

configureStorageNamespace('ns_board');

bootstrapNodeSeekTheme({
  classPrefix: 'ns-board',
  mountId: 'ns-board-mount',
  lightBg: '#eef2f6',
  darkBg: '#0b1118',
  menuToggleLabel: '切换 Modern Board / 原版 NodeSeek',
  loadSettings,
  saveSettings,
  mountApp: (host) => render(<App />, host),
});
