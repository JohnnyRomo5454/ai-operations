import { App } from '../app.tsx';
import { DeskContext } from '../desk.ts';
import { draw } from '../draw.ts';
import { langHere } from '../router.ts';
import { Enter } from './enter.tsx';
import { Office } from './office.ts';
import '../style.css';

const root = document.getElementById('app');
if (root) {
  const show = draw(root);
  const open = async (): Promise<void> => {
    const office = await Office.open();
    if (!office) return show(<Enter lang={langHere()} onEnter={() => void open()} />);
    show(<DeskContext value={office}><App office={office} /></DeskContext>);
  };
  await open();
}
