import { render } from 'preact';
import './styles/tokens.css';
import './styles/shell.css';
import './styles/tier3.css';
import { mountNodeSeekTheme } from '@ns-shared/theme/boot';
import manifest from '../theme.json';
import { App } from './App';

/**
 * Starter shell routes: unimplemented pages (e.g. /notification, /space/*)
 * downgrade to Tier 3 before first paint instead of hiding native NodeSeek UI.
 * Expand or remove `shellRoutes` as you implement more views.
 */
const STARTER_SHELL_ROUTES = ['/', '/categories/', '/post-', '/award', '/search', '/page-'] as const;

mountNodeSeekTheme(manifest, {
  shellRoutes: STARTER_SHELL_ROUTES,
  mountApp: (host, runtime) => render(<App runtime={runtime} />, host),
});
