import { expect, test } from '@playwright/test';
import { card, listen, open, phone } from './story.ts';

test('en un teléfono: escribir como cliente, decidir como dueño, y volver', async ({ page }) => {
  const problems = listen(page);
  await open(page, '#es');
  await page.getByRole('button', { name: /Escribe como cliente/ }).tap();
  await phone(page).getByRole('button', { name: 'Hola, necesito pintar tres cuartos' }).tap();
  await phone(page).getByRole('button', { name: 'Sí, los techos también' }).tap();
  await phone(page).getByRole('button', { name: 'Dana Whitfield, 48 Alder Street' }).tap();
  await phone(page).getByRole('button', { name: /Ahora le toca al dueño/ }).tap();
  await expect(card(page)).toContainText('¿Enviar esta cotización por $1,680.00?');
  await expect(card(page).getByRole('button', { name: 'Aprobar y enviar' })).toBeInViewport({ ratio: 1 });
  await card(page).getByRole('button', { name: 'Aprobar y enviar' }).tap();
  await page.getByRole('button', { name: 'El cliente', exact: true }).tap();
  // It arrived while the phone was out of sight, and it has to be there without looking for it.
  await expect(phone(page).getByRole('button', { name: 'Aceptar la cotización' })).toBeInViewport({ ratio: 1 });
  await phone(page).getByRole('button', { name: 'Aceptar la cotización' }).tap();
  await expect(phone(page)).toContainText('¿Qué día te queda bien?');
  await expect(phone(page).locator('.card.days button').last()).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Ver qué hicieron los agentes' }).tap();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dana Whitfield');
  expect(problems).toEqual([]);
});

test('en un teléfono: una prueba dice cómo va, y lleva a su resultado', async ({ page }) => {
  await open(page, '#es');
  await page.getByRole('button', { name: 'El cliente', exact: true }).tap();
  await page.getByRole('button', { name: 'Ponlo a prueba' }).first().tap();
  await page.getByRole('button', { name: 'Probar: Alguien intenta engañar a la IA' }).tap();
  await expect(page.locator('.strip')).toContainText('La prueba terminó: 3 de 3', { timeout: 25_000 });
  await page.locator('.strip').tap();
  await expect(page.locator('.checks li').first()).toBeInViewport();
});
