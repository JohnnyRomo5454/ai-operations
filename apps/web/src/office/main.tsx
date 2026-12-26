import { createRoot } from 'react-dom/client';
import { App } from '../app.tsx';
import { DeskContext } from '../desk.ts';
import { langHere } from '../router.ts';
import { Enter } from './enter.tsx';
import { Office } from './office.ts';
import '../style.css';

const root = document.getElementById('app');
if (root) {
  const page = createRoot(root);
  const open = async (): Promise<void> => {
    const office = await Office.open();
    if (!office) return page.render(<Enter lang={langHere()} onEnter={() => void open()} />);
    page.render(<DeskContext value={office}><App office={office} /></DeskContext>);
  };
  await open();
}
