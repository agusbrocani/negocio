import { useState } from 'react';
import { Link } from 'react-router';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, Cargando, ErrorCarga, Modal } from '../componentes/comunes';
import { hoyISO, plata } from '../formato';
import { MEDIOS, type Medio } from '../tipos';

interface VentaDia {
  id: number;
  hora: string;
  total: number;
  anulada_en: string | null;
  motivo_anulacion: string | null;
  vendio: string;
  anulo: string | null;
  items: { descripcion: string; cantidad: number; precio: number; no_cargado: boolean }[];
  pagos: { medio: Medio; monto: number }[];
}

interface CobroTrabajo {
  id: number;
  hora: string;
  medio: Medio;
  monto: number;
  trabajo_id: number;
  descripcion: string;
  cliente: string;
  cobro: string;
}

type Totales = Record<Medio, number> & { total: number };

interface Dia {
  dia: string;
  ventas: VentaDia[];
  cobros: CobroTrabajo[];
  totales: Totales;
  totalesCobros: Totales;
}

const detalle = (v: VentaDia) => v.items.map((i) => `${i.cantidad} ${i.descripcion}`).join(', ');
const textoPago = (v: VentaDia) =>
  v.pagos.length === 1 && v.pagos[0] ? v.pagos[0].medio : v.pagos.map((p) => `${p.medio} ${plata(p.monto)}`).join(' · ');

export function Ventas() {
  const avisar = useAvisar();
  const hoy = hoyISO();
  const [dia, setDia] = useState(hoy);
  const datos = useDatos<Dia>(`/ventas?dia=${dia || hoy}`);
  const [anulando, setAnulando] = useState<VentaDia | null>(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function anular(venta: VentaDia) {
    if (!motivo.trim()) {
      setError('Ingresá el motivo.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>(`/ventas/${venta.id}/anular`, { motivo });
      avisar(r.mensaje);
      setAnulando(null);
      datos.recargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  const d = datos.datos;
  return (
    <>
      <div className="encabezado">
        <h1>Ventas del día</h1>
        <label className="campo" style={{ flex: '0 0 220px' }}>
          <span className="rotulo">Día</span>
          <input className="control" type="date" value={dia} max={hoy} onChange={(e) => setDia(e.target.value)} />
        </label>
      </div>

      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!d && !datos.error && <Cargando />}
      {d && (
        <>
          <div className="numeros">
            {MEDIOS.map((m) => (
              <div key={m} className="numero">
                <span className="rotulo">{m}</span>
                <span className="valor">{plata(d.totales[m])}</span>
              </div>
            ))}
            <div className="numero numero-destacado">
              <span className="rotulo">Total</span>
              <span className="valor">{plata(d.totales.total)}</span>
            </div>
          </div>
          {d.totalesCobros.total !== 0 && (
            <p className="nota">
              Además se cobraron {plata(d.totalesCobros.total)} en trabajos (están abajo, aparte de las ventas).
            </p>
          )}

          {d.ventas.length === 0 ? (
            <p className="vacio">No hay ventas este día.</p>
          ) : (
            <div className="tabla-caja">
              <table className="tabla tabla-media">
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Detalle</th>
                    <th>Vendió</th>
                    <th>Pago</th>
                    <th className="num">Total</th>
                    <th className="accion">
                      <span className="oculto-visual">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {d.ventas.map((v) => (
                    <tr key={v.id} className={v.anulada_en ? 'anulada' : undefined}>
                      <td>{v.hora}</td>
                      <td>
                        <span className="detalle">{detalle(v)}</span>
                        {v.anulada_en && (
                          <div className="nota">
                            La anuló {v.anulo}: {v.motivo_anulacion}
                          </div>
                        )}
                      </td>
                      <td>{v.vendio}</td>
                      <td>{textoPago(v)}</td>
                      <td className="num">{plata(v.total)}</td>
                      <td className="accion">
                        {v.anulada_en ? (
                          <span className="etiqueta etiqueta-error">ANULADA</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-chico btn-suave"
                            onClick={() => {
                              setAnulando(v);
                              setMotivo('');
                              setError('');
                            }}
                          >
                            Anular
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {d.cobros.length > 0 && (
            <>
              <h2>Cobros de trabajos · {plata(d.totalesCobros.total)}</h2>
              <div className="tabla-caja">
                <table className="tabla tabla-media">
                  <thead>
                    <tr>
                      <th>Hora</th>
                      <th>Trabajo</th>
                      <th>Cobró</th>
                      <th>Medio</th>
                      <th className="num">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.cobros.map((c) => (
                      <tr key={c.id}>
                        <td>{c.hora}</td>
                        <td>
                          <Link to={`/trabajos/${c.trabajo_id}`}>{c.descripcion}</Link>
                          {c.cliente && <span className="nota"> · {c.cliente}</span>}
                          {c.monto < 0 && <div className="nota">Devolución de seña</div>}
                        </td>
                        <td>{c.cobro}</td>
                        <td>{c.medio}</td>
                        <td className="num">{plata(c.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {anulando && (
        <Modal titulo={`¿Anular la venta de las ${anulando.hora}?`} alCerrar={() => setAnulando(null)}>
          <p>
            <strong>{detalle(anulando)}.</strong> Total: {plata(anulando.total)}
          </p>
          <p>El stock vuelve y los pagos se descuentan del día. Queda registrado quién la anuló.</p>
          <AvisoError mensaje={error} />
          <label className="campo">
            <span className="rotulo">Motivo</span>
            <input
              className="control"
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && !ocupado && anular(anulando)}
              maxLength={300}
            />
          </label>
          <div className="modal-acciones">
            <button type="button" className="btn btn-peligro" onClick={() => anular(anulando)} disabled={ocupado}>
              Anular Venta
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setAnulando(null)}>
              No anular
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
