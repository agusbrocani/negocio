import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router';
import { App } from '../../src/App';
import { ProveedorAvisos } from '../../src/avisos';
import { ProveedorSesion, useSesion } from '../../src/sesion';
import type { Usuario } from '../../src/tipos';
import { ProveedorVentaActual } from '../../src/ventaActual';
import { apiFalsa, type Manejador } from './api-falsa';

export const ADMIN: Usuario = { id: 1, nombre: 'Oscar', mail: 'admin@ejemplo.com', rol: 'Administrador' };
export const VENDEDOR: Usuario = { id: 2, nombre: 'Vendedor de ejemplo', mail: 'vendedor@ejemplo.com', rol: 'Vendedor' };
export const NEGOCIO = 'Cerrajería Oscar';

export interface Opciones {
  // Dirección inicial: '/trabajos/5' o, para pasar estado, { pathname: '/entrar', state: { desde: '/ventas' } }.
  ruta?: InitialEntry;
  // Patrón de la ruta para useParams: '/trabajos/:id'. Por defecto, la dirección inicial sin la consulta.
  patron?: string;
  // Quién tiene la sesión abierta. Por defecto, el administrador; null, nadie.
  usuario?: Usuario | null;
  // Respuestas de la API para esta prueba (ver api-falsa.ts).
  api?: Record<string, Manejador>;
}

// Muestra dónde está parado el navegador simulado, para comprobar a qué pantalla se fue.
function Ubicacion() {
  const l = useLocation();
  return <output data-testid="ubicacion">{l.pathname + l.search}</output>;
}

export const ubicacion = () => screen.getByTestId('ubicacion').textContent;

function CuandoHaySesion({ children }: { children: ReactNode }) {
  const { estado } = useSesion();
  return estado === 'cargando' ? null : <>{children}</>;
}

function Proveedores({ ruta, children }: { ruta: InitialEntry; children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={[ruta]}>
      <ProveedorAvisos>
        <ProveedorSesion>
          <ProveedorVentaActual>{children}</ProveedorVentaActual>
        </ProveedorSesion>
      </ProveedorAvisos>
    </MemoryRouter>
  );
}

function declararSesion(o: Opciones) {
  const usuario = o.usuario === undefined ? ADMIN : o.usuario;
  apiFalsa.usar({ 'GET /auth/yo': { datos: { usuario, negocio: NEGOCIO } }, ...o.api });
}

// Una pantalla o componente sola, con la sesión, los avisos y la venta actual, como dentro de la app.
// Si navega a otra dirección, la pantalla desaparece y ubicacion() dice adónde fue.
export function renderizarPagina(ui: ReactElement, o: Opciones = {}) {
  declararSesion(o);
  const ruta = o.ruta ?? '/';
  const camino = typeof ruta === 'string' ? ruta : (ruta.pathname ?? '/');
  const patron = o.patron ?? camino.split('?')[0]!;
  const persona = userEvent.setup();
  const resultado = render(
    <Proveedores ruta={ruta}>
      <CuandoHaySesion>
        <Routes>
          <Route path={patron} element={ui} />
          <Route path="*" element={null} />
        </Routes>
        <Ubicacion />
      </CuandoHaySesion>
    </Proveedores>,
  );
  return { persona, ...resultado };
}

// La app entera (rutas, menú y pantallas), como la ve quien entra. /resumen contesta vacío salvo que se declare otra cosa.
export function renderizarApp(o: Opciones = {}) {
  apiFalsa.usar({ 'GET /resumen': { datos: {} } });
  declararSesion(o);
  const persona = userEvent.setup();
  const resultado = render(
    <Proveedores ruta={o.ruta ?? '/'}>
      <App />
      <Ubicacion />
    </Proveedores>,
  );
  return { persona, ...resultado };
}
