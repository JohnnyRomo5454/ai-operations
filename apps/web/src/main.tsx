import { App } from './app.tsx';
import { Demo } from './demo/demo.ts';
import { DemoContext } from './demo/context.ts';
import { DeskContext } from './desk.ts';
import { draw } from './draw.ts';
import './style.css';

const root = document.getElementById('app');
if (root) {
  const demo = await Demo.open();
  draw(root)(<DeskContext value={demo}><DemoContext value={demo}><App /></DemoContext></DeskContext>);
}
