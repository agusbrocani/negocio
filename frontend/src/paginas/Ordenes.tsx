import { Link, useNavigate } from 'react-router';
import { useDatos } from '../api';
import { Cargando, ErrorCarga, EtiquetaEstado } from '../componentes/comunes';
import { fechaCorta, plata, plural } from '../formato';
import type { OrdenResumen } from '../tipos';

export function Ordenes() {
  const datos = useDatos<{ ordenes: OrdenResumen[]; faltantes: number }>('/ordenes');
  const navegar = useNavigate();
  const d = datos.datos;

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de Compra</h1>
        <Link to="/ordenes/nueva" className="btn btn-amarillo">
          Nueva orden
        </Link>
      </div>
      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!d && !datos.error && <Cargando />}
      {d && d.faltantes > 0 && (
        <div className="aviso aviso-alerta aviso-con-accion">
          <span>
            {d.faltantes === 1
              ? '1 artículo está por debajo del mínimo y todavía no lo pediste.'
              : `${d.faltantes} artículos están por debajo del mínimo y todavía no los pediste.`}
          </span>
          <Link to="/ordenes/nueva" className="btn btn-chico btn-borde">
            Ver faltantes
          </Link>
        </div>
      )}
      {d && d.ordenes.length === 0 && <p className="vacio">Todavía no hay órdenes de compra.</p>}
      {d && d.ordenes.length > 0 && (
        <div className="tabla-caja">
          <table className="tabla tabla-ancha">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Proveedor</th>
                <th>Fecha</th>
                <th>Pidió</th>
                <th>Estado</th>
                <th>Falta recibir</th>
                <th className="num">Total estimado</th>
                <th className="accion">
                  <span className="oculto-visual">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.ordenes.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link to={`/ordenes/${o.id}`}>Nº {o.id}</Link>
                  </td>
                  <td>{o.proveedor}</td>
                  <td>{fechaCorta(o.creada_en)}</td>
                  <td>{o.pidio}</td>
                  <td>
                    <EtiquetaEstado estado={o.estado} />
                  </td>
                  <td>{o.estado !== 'PENDIENTE' ? '—' : o.falta_recibir === 0 ? 'Nada' : plural(o.falta_recibir, 'artículo', 'artículos')}</td>
                  <td className="num">{plata(o.total_estimado)}</td>
                  <td className="accion">
                    {o.estado === 'PENDIENTE' ? (
                      <button type="button" className="btn btn-chico btn-borde" onClick={() => navegar(`/ordenes/${o.id}`)}>
                        Registrar recepción
                      </button>
                    ) : (
                      <Link to={`/ordenes/${o.id}`} className="btn btn-chico btn-suave">
                        Ver
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
