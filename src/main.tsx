import '@fontsource-variable/familjen-grotesk';
import '@fontsource-variable/spline-sans-mono';
import { render } from '@solidjs/web';
import { App } from './App.tsx';
import './themes.css';
import './styles.css';

render(() => <App />, document.getElementById('root')!);
