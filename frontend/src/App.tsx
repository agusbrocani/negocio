import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { Cargando, Logo } from './componentes/comunes';
import { Marco } from './componentes/Marco';
import { ConfirmarMail, Entrar, NuevaContrasena, Recuperar, Registrarse } from './paginas/Acceso';
import { Articulo } from './paginas/Articulo';
import { Articulos } from './paginas/Articulos';
import { CambiarContrasena } from './paginas/CambiarContrasena';
import { ListaPrecios } from './paginas/ListaPrecios';
import { NoCargados } from './paginas/NoCargados';
import { OrdenEditar } from './paginas/OrdenEditar';
import { OrdenRecepcion } from './paginas/OrdenRecepcion';
import { Ordenes } from './paginas/Ordenes';
import { Proveedores } from './paginas/Proveedores';
import { RegistrarPago } from './paginas/RegistrarPago';
import { Registro } from './paginas/Registro';
import { Reportes } from './paginas/Reportes';
import { Trabajo } from './paginas/Trabajo';
import { Trabajos } from './paginas/Trabajos';
import { Usuarios } from './paginas/Usuarios';
import { Venta } from './paginas/Venta';
import { Ventas } from './paginas/Ventas';
import { useSesion } from './sesion';

function SinConexion() {
  const { reintentar } = useSesion();
  return (
    <div className="acceso">
      <div className="acceso-caja">
        <Logo ancho={110} />
        <h1>No se pudo conectar</h1>
        <p>
          La app no responde. Revisá que la computadora donde está instalada esté prendida y que esta computadora esté conectada a
          la misma red.
        </p>
        <button type="button" className="btn btn-amarillo btn-grande" onClick={reintentar}>
          Probar de nuevo
        </button>
      </div>
    </div>
  );
}

function RequiereSesion({ children }: { children: ReactNode }) {
  const { usuario, cerroSesion } = useSesion();
  const lugar = useLocation();
  if (!usuario) return <Navigate to="/entrar" replace state={cerroSesion ? null : { desde: lugar.pathname + lugar.search }} />;
  return <>{children}</>;
}

function SinSesion({ children }: { children: ReactNode }) {
  const { usuario } = useSesion();
  const lugar = useLocation();
  if (usuario) {
    // Al iniciar sesión, la sesión abierta se dibuja antes que la navegación de Entrar: hay que ir a donde quería ir.
    const desde = (lugar.state as { desde?: string } | null)?.desde;
    return <Navigate to={desde && desde !== '/entrar' ? desde : '/venta'} replace />;
  }
  return <>{children}</>;
}

function SoloAdmin({ children }: { children: ReactNode }) {
  const { esAdmin } = useSesion();
  if (!esAdmin) {
    return (
      <div className="vacio">
        Esta pantalla es sólo para administradores. <Link to="/venta">Ir a Registrar Venta</Link>
      </div>
    );
  }
  return <>{children}</>;
}

function NoExiste() {
  return (
    <div className="vacio">
      Esta pantalla no existe. <Link to="/venta">Ir a Registrar Venta</Link>
    </div>
  );
}

export function App() {
  const { estado } = useSesion();
  if (estado === 'cargando') return <Cargando texto="Abriendo…" />;
  if (estado === 'sin-conexion') return <SinConexion />;

  const admin = (pantalla: ReactNode) => <SoloAdmin>{pantalla}</SoloAdmin>;
  return (
    <Routes>
      <Route path="/entrar" element={<SinSesion><Entrar /></SinSesion>} />
      <Route path="/registrarse" element={<SinSesion><Registrarse /></SinSesion>} />
      <Route path="/recuperar" element={<SinSesion><Recuperar /></SinSesion>} />
      <Route path="/confirmar-mail" element={<ConfirmarMail />} />
      <Route path="/nueva-contrasena" element={<NuevaContrasena />} />
      <Route element={<RequiereSesion><Marco /></RequiereSesion>}>
        <Route path="/" element={<Navigate to="/venta" replace />} />
        <Route path="/venta" element={<Venta />} />
        <Route path="/ventas" element={<Ventas />} />
        <Route path="/trabajos" element={<Trabajos />} />
        <Route path="/trabajos/nuevo" element={<Trabajo />} />
        <Route path="/trabajos/:id" element={<Trabajo />} />
        <Route path="/pagos" element={<RegistrarPago />} />
        <Route path="/ordenes" element={<Ordenes />} />
        <Route path="/ordenes/nueva" element={<OrdenEditar />} />
        <Route path="/ordenes/:id" element={<OrdenRecepcion />} />
        <Route path="/ordenes/:id/editar" element={<OrdenEditar />} />
        <Route path="/articulos" element={<Articulos />} />
        <Route path="/articulos/nuevo" element={admin(<Articulo />)} />
        <Route path="/articulos/:id" element={admin(<Articulo />)} />
        <Route path="/no-cargados" element={admin(<NoCargados />)} />
        <Route path="/lista-precios" element={admin(<ListaPrecios />)} />
        <Route path="/proveedores" element={admin(<Proveedores />)} />
        <Route path="/reportes" element={admin(<Reportes />)} />
        <Route path="/usuarios" element={admin(<Usuarios />)} />
        <Route path="/registro" element={admin(<Registro />)} />
        <Route path="/cambiar-contrasena" element={<CambiarContrasena />} />
        <Route path="*" element={<NoExiste />} />
      </Route>
    </Routes>
  );
}
