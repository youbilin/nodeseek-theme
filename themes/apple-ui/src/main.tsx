import { render } from 'preact';
import './styles/tokens.css';
import './styles/shell.css';
import './styles/tier3.css';
import { bootstrapNodeSeekTheme } from '@ns-shared/bootstrap/prepaint';
import { configureStorageNamespace, loadSettings, saveSettings } from './services/storage';
import { App } from './App';

configureStorageNamespace('ns_apple');

bootstrapNodeSeekTheme({
  classPrefix: 'ns-apple',
  mountId: 'ns-apple-mount',
  lightBg: '#f5f5f7',
  darkBg: '#0e0e10',
  menuToggleLabel: '切换 Apple UI / 原版 NodeSeek',
  loadSettings,
  saveSettings,
  mountApp: (host) => render(<App />, host),
});
