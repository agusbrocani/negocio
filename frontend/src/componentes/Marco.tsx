import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { api } from '../api';
import { useSesion, useUsuario } from '../sesion';
import { useVentaActual } from '../ventaActual';
import { Confirmar, Logo } from './comunes';

const COMUNES: [string, string][] = [
  ['Registrar Venta', '/venta'],
  ['Ventas del día', '/ventas'],
  ['Trabajos', '/trabajos'],
  ['Órdenes de Compra', '/ordenes'],
  ['Artículos', '/articulos'],
];

const DE_ADMIN: [string, string][] = [
  ['Ítems No Cargados', '/no-cargados'],
  ['Lista de Precios', '/lista-precios'],
  ['Proveedores', '/proveedores'],
  ['Reportes', '/reportes'],
  ['Usuarios', '/usuarios'],
  ['Registro de Cambios', '/registro'],
];

// Menú de la izquierda y el contenido de cada pantalla. En ventanas angostas el menú se abre con un botón.
export function Marco() {
  const { negocio, esAdmin, salir } = useSesion();
  const usuario = useUsuario();
  const { renglones } = useVentaActual();
  const { pathname } = useLocation();
  const [abierto, setAbierto] = useState(false);
  const [confirmarSalida, setConfirmarSalida] = useState(false);
  const [resumen, setResumen] = useState<{ noCargados?: number; usuariosSinRol?: number }>({});

  useEffect(() => {
    setAbierto(false);
    if (!esAdmin) return;
    const control = new AbortController();
    api.get<typeof resumen>('/resumen', control.signal).then(setResumen, () => undefined);
    return () => control.abort();
  }, [pathname, esAdmin]);

  async function cerrarSesion() {
    setConfirmarSalida(false);
    // Sin sesión, RequiereSesion manda a Iniciar Sesión. Navegar también desde acá competía con esa redirección.
    await salir();
  }

  const insignias: Record<string, number | undefined> = {
    '/no-cargados': resumen.noCargados,
    '/usuarios': resumen.usuariosSinRol,
  };

  const enlace = ([texto, ruta]: [string, string]) => (
    <NavLink key={ruta} to={ruta} className="menu-enlace">
      <span>{texto}</span>
      {!!insignias[ruta] && (
        <span className="insignia" aria-label={`${insignias[ruta]} pendientes`}>
          {insignias[ruta]}
        </span>
      )}
    </NavLink>
  );

  return (
    <div className="app">
      <header className="barra-angosta">
        <p>{negocio}</p>
        <button type="button" onClick={() => setAbierto(true)} aria-expanded={abierto} aria-controls="menu">
          Menú
        </button>
      </header>
      <div className={abierto ? 'velo visible' : 'velo'} onClick={() => setAbierto(false)} />
      <aside id="menu" className={abierto ? 'menu abierto' : 'menu'}>
        <div className="menu-marca">
          <Logo ancho={92} />
          <p>{negocio}</p>
        </div>
        <nav aria-label="Principal">{COMUNES.map(enlace)}</nav>
        {esAdmin && <nav aria-label="Administración">{DE_ADMIN.map(enlace)}</nav>}
        <div className="menu-cuenta">
          <p>
            {usuario.nombre} · {usuario.rol}
          </p>
          <NavLink to="/cambiar-contrasena">Cambiar Contraseña</NavLink>
          <button type="button" onClick={() => (renglones.length ? setConfirmarSalida(true) : cerrarSesion())}>
            Cerrar Sesión
          </button>
        </div>
      </aside>
      <main className="contenido">
        <Outlet />
      </main>
      {confirmarSalida && (
        <Confirmar
          titulo="¿Cerrar la sesión?"
          textoSi="Salir igual"
          textoNo="Volver a la venta"
          peligro
          alConfirmar={cerrarSesion}
          alCerrar={() => setConfirmarSalida(false)}
        >
          <p>Tenés una venta sin cobrar. Si salís, se pierde.</p>
        </Confirmar>
      )}
    </div>
  );
}
