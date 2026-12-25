import { waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { apiFalsa } from './ayuda/api-falsa';
import { NEGOCIO } from './ayuda/renderizar';

it('arranca la app en #root con la sesión, los avisos y la venta actual, y sin sesión muestra Iniciar Sesión', async () => {
  const raiz = document.createElement('div');
  raiz.id = 'root';
  document.body.appendChild(raiz);
  apiFalsa.usar({ 'GET /auth/yo': { datos: { usuario: null, negocio: NEGOCIO } } });

  await import('../src/main');

  expect(await within(raiz).findByRole('heading', { name: 'Iniciar Sesión' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/entrar');
  expect(within(raiz).getByText(NEGOCIO)).toBeInTheDocument();
  expect(document.title).toBe(NEGOCIO);
  expect(within(raiz).getByRole('status')).toHaveAttribute('aria-live', 'polite');
  await waitFor(() => expect(sessionStorage.getItem('venta-actual')).toBe('[]'));
  expect(apiFalsa.llamadasA('GET /auth/yo').length).toBeGreaterThan(0);
});
