import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, Cargando, ErrorCarga, Modal, useDemorado } from '../componentes/comunes';
import { cuando, leerNumero, plata, precioTexto } from '../formato';
import { useSesion } from '../sesion';
import type { Articulo, CambioPrecio } from '../tipos';

const bajo = (a: Articulo) => a.stock !== null && a.minimo !== null && a.minimo > 0 && a.stock < a.minimo;

function Stock({ a }: { a: Articulo }) {
  if (a.tipo === 'Servicio') return <span className="nota">Servicio</span>;
  return (
    <>
      {a.stock ?? 0} {bajo(a) && <span className="etiqueta etiqueta-alerta">Bajo</span>}
    </>
  );
}

export function Articulos() {
  const { esAdmin } = useSesion();
  const navegar = useNavigate();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const q = useDemorado(busca.trim(), 250);
  const datos = useDatos<Articulo[]>(`/articulos?q=${encodeURIComponent(q)}&filtro=${esAdmin ? filtro : 'todos'}`);
  const [actualizando, setActualizando] = useState<Articulo | null>(null);

  return (
    <>
      <div className="encabezado">
        <h1>Artículos</h1>
        {esAdmin && (
          <div className="acciones">
            <Link to="/lista-precios" className="btn btn-borde">
              Importar Lista de Precios
            </Link>
            <Link to="/articulos/nuevo" className="btn btn-amarillo">
              Nuevo artículo
            </Link>
          </div>
        )}
      </div>
      <div className="campos">
        <label className="campo campo-ancho">
          <span className="rotulo">Buscar artículo o código</span>
          <input className="control" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} autoComplete="off" />
        </label>
        {esAdmin && (
          <label className="campo campo-chico">
            <span className="rotulo">Mostrar</span>
            <select className="control" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="todos">Todos</option>
              <option value="stock-bajo">Stock bajo</option>
              <option value="servicios">Servicios</option>
              <option value="bajas">Dados de baja</option>
            </select>
          </label>
        )}
      </div>

      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!datos.datos && !datos.error && <Cargando />}
      {datos.datos && datos.datos.length === 0 && <p className="vacio">No hay artículos que coincidan.</p>}
      {datos.datos && datos.datos.length > 0 && esAdmin && (
        <div className="tabla-caja">
          <table className="tabla tabla-ancha">
            <thead>
              <tr>
                <th>Código</th>
                <th>Artículo</th>
                <th>Stock</th>
                <th className="num">Mínimo</th>
                <th className="num">Costo</th>
                <th className="num">Ganancia</th>
                <th className="num">Precio</th>
                <th className="accion">
                  <span className="oculto-visual">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {datos.datos.map((a) => (
                <tr key={a.id} className={a.activo ? undefined : 'de-baja'}>
                  <td>{a.codigo ?? '—'}</td>
                  <td>
                    {a.nombre}
                    {a.descuenta_de_nombre && <div className="nota">Descuenta de {a.descuenta_de_nombre}</div>}
                  </td>
                  <td>
                    <Stock a={a} />
                  </td>
                  <td className="num">{a.tipo === 'Producto' ? a.minimo : ''}</td>
                  <td className="num">{plata(a.costo)}</td>
                  <td className="num">{a.costo != null && a.precio != null ? plata(a.precio - a.costo) : ''}</td>
                  <td className="num">{precioTexto(a.precio)}</td>
                  <td className="accion">
                    <button type="button" className="btn btn-chico btn-suave" onClick={() => navegar(`/articulos/${a.id}`)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {datos.datos && datos.datos.length > 0 && !esAdmin && (
        <div className="tabla-caja">
          <table className="tabla tabla-angosta">
            <thead>
              <tr>
                <th>Código</th>
                <th>Artículo</th>
                <th>Stock</th>
                <th className="num">Precio</th>
                <th className="accion">
                  <span className="oculto-visual">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {datos.datos.map((a) => (
                <tr key={a.id}>
                  <td>{a.codigo ?? '—'}</td>
                  <td>{a.nombre}</td>
                  <td>
                    <Stock a={a} />
                  </td>
                  <td className="num">{precioTexto(a.precio)}</td>
                  <td className="accion">
                    {(a.precio !== null || a.tipo === 'Producto') && (
                      <button type="button" className="btn btn-chico btn-suave" onClick={() => setActualizando(a)}>
                        Actualizar Precio
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {actualizando && (
        <ActualizarPrecio
          articulo={actualizando}
          alCerrar={() => setActualizando(null)}
          alGuardar={() => {
            setActualizando(null);
            datos.recargar();
          }}
        />
      )}
    </>
  );
}

function ActualizarPrecio({ articulo, alCerrar, alGuardar }: { articulo: Articulo; alCerrar: () => void; alGuardar: () => void }) {
  const avisar = useAvisar();
  const historial = useDatos<CambioPrecio[]>(`/articulos/${articulo.id}/precios`);
  const [precio, setPrecio] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function guardar() {
    const p = leerNumero(precio);
    if (p === null || p <= 0) {
      setError('Ingresá un precio mayor que cero.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.put<{ mensaje: string }>(`/articulos/${articulo.id}/precio`, { precio: p });
      avisar(r.mensaje);
      alGuardar();
    } catch (e) {
      setError(mensajeDe(e));
      setOcupado(false);
    }
  }

  return (
    <Modal titulo={`Actualizar Precio · ${articulo.nombre}`} alCerrar={alCerrar}>
      <p>
        Precio actual: <strong>{precioTexto(articulo.precio)}</strong>
      </p>
      <AvisoError mensaje={error} />
      <label className="campo">
        <span className="rotulo">Precio nuevo</span>
        <input
          className="control control-numero"
          inputMode="decimal"
          value={precio}
          onChange={(e) => {
            setPrecio(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => e.key === 'Enter' && guardar()}
        />
      </label>
      {historial.datos && historial.datos.length > 0 && (
        <>
          <h3>Cambios anteriores</h3>
          <div className="tabla-caja" style={{ border: '1px solid var(--linea)' }}>
            <table className="tabla">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th className="num">Antes</th>
                  <th className="num">Después</th>
                  <th>Quién</th>
                </tr>
              </thead>
              <tbody>
                {historial.datos.slice(0, 5).map((h, i) => (
                  <tr key={i}>
                    <td>{cuando(h.fecha)}</td>
                    <td className="num">{h.precio_antes === null ? '—' : precioTexto(h.precio_antes)}</td>
                    <td className="num">{precioTexto(h.precio_despues)}</td>
                    <td>
                      {h.quien ?? '—'}, {h.origen}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="modal-acciones">
        <button type="button" className="btn btn-amarillo" onClick={guardar} disabled={ocupado}>
          Guardar precio
        </button>
        <button type="button" className="btn btn-borde" onClick={alCerrar}>
          Cancelar
        </button>
      </div>
    </Modal>
  );
}
