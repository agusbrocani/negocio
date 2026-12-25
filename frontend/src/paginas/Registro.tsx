import { useState } from 'react';
import { useDatos } from '../api';
import { Cargando, ErrorCarga } from '../componentes/comunes';
import { cuando, hoyISO, sumarDias } from '../formato';

interface Cambio {
  id: number;
  fecha: string;
  tipo: string;
  descripcion: string;
  antes: string | null;
  despues: string | null;
  quien: string | null;
}

// Consultar Registro de Cambios: quién cambió qué y cuándo.
export function Registro() {
  const filtros = useDatos<{ usuarios: { id: number; nombre: string }[]; tipos: string[] }>('/registro/filtros');
  const hoy = hoyISO();
  const [usuario, setUsuario] = useState('');
  const [tipo, setTipo] = useState('');
  const [desde, setDesde] = useState(sumarDias(hoy, -6));
  const [hasta, setHasta] = useState(hoy);
  const params = new URLSearchParams();
  if (usuario) params.set('usuario_id', usuario);
  if (tipo) params.set('tipo', tipo);
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  const datos = useDatos<Cambio[]>(`/registro?${params.toString()}`);

  return (
    <>
      <h1>Registro de Cambios</h1>
      <div className="campos">
        <label className="campo">
          <span className="rotulo">Quién</span>
          <select className="control" value={usuario} onChange={(e) => setUsuario(e.target.value)}>
            <option value="">Todos</option>
            {filtros.datos?.usuarios.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span className="rotulo">Qué</span>
          <select className="control" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todo</option>
            {filtros.datos?.tipos.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="campo campo-chico">
          <span className="rotulo">Desde</span>
          <input className="control" type="date" value={desde} max={hasta || hoy} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="campo campo-chico">
          <span className="rotulo">Hasta</span>
          <input className="control" type="date" value={hasta} min={desde} max={hoy} onChange={(e) => setHasta(e.target.value)} />
        </label>
      </div>
      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!datos.datos && !datos.error && <Cargando />}
      {datos.datos && datos.datos.length === 0 && <p className="vacio">No hay cambios con esos filtros.</p>}
      {datos.datos && datos.datos.length > 0 && (
        <>
          <div className="tabla-caja">
            <table className="tabla tabla-ancha">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th>Quién</th>
                  <th>Qué hizo</th>
                  <th>Antes</th>
                  <th>Después</th>
                </tr>
              </thead>
              <tbody>
                {datos.datos.map((c) => (
                  <tr key={c.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{cuando(c.fecha)}</td>
                    <td>{c.quien ?? '—'}</td>
                    <td>{c.descripcion}</td>
                    <td>{c.antes ?? ''}</td>
                    <td>{c.despues ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {datos.datos.length >= 500 && <p className="nota">Se muestran los últimos 500 cambios. Acortá las fechas para ver los anteriores.</p>}
        </>
      )}
    </>
  );
}
