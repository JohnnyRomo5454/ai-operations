import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { Demo } from './demo/demo.ts';
import { DemoContext } from './demo/context.ts';
import { DeskContext } from './desk.ts';
import './style.css';

const root = document.getElementById('app');
if (root) {
  const demo = await Demo.open();
  createRoot(root).render(<DeskContext value={demo}><DemoContext value={demo}><App /></DemoContext></DeskContext>);
}
