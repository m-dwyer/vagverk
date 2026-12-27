import '@fontsource-variable/familjen-grotesk';
import '@fontsource-variable/inter';
import '@fontsource-variable/spline-sans-mono';
import { render } from '@solidjs/web';
import { App } from './App.tsx';
import './palettes.css';
import './forms.css';
import './styles.css';
import './own-wave.css';
import './hits.css';
import './tips.css';

render(() => <App />, document.getElementById('root')!);
