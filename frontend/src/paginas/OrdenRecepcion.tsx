import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ErrorApi, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, Cargando, Confirmar, ErrorCarga, EtiquetaEstado, Modal } from '../componentes/comunes';
import { fechaCorta, leerEntero, plata } from '../formato';
import { useSesion } from '../sesion';
import type { OrdenDetalle } from '../tipos';

interface Exceso {
  nombre: string;
  pendiente: number;
  llego: number;
}

// Registrar Recepción de Orden de Compra; si la orden ya está cerrada, sólo se ve.
export function OrdenRecepcion() {
  const { id } = useParams();
  const navegar = useNavigate();
  const avisar = useAvisar();
  // El costo es sólo para el Administrador: al Vendedor la API no se lo manda.
  const { esAdmin } = useSesion();
  const orden = useDatos<OrdenDetalle>(`/ordenes/${id}`);
  const [llego, setLlego] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [exceso, setExceso] = useState<{ lista: Exceso[]; reintentar: () => void } | null>(null);
  const [cerrando, setCerrando] = useState(false);

  useEffect(() => {
    setLlego({});
  }, [orden.datos]);

  if (orden.error) return <ErrorCarga mensaje={orden.error} reintentar={orden.recargar} />;
  const o = orden.datos;
  if (!o) return <Cargando />;
  const pendiente = o.estado === 'PENDIENTE';

  const cantidad = (articuloId: number) => leerEntero(llego[articuloId] ?? '0');
  const invalida = o.items.some((i) => {
    const n = cantidad(i.articulo_id);
    return n === null || n < 0;
  });

  async function registrar(items: { articulo_id: number; cantidad: number }[], cerrar: boolean, confirmar = false) {
    setOcupado(true);
    setError('');
    try {
      const r = await api.post<{ estado: string; mensaje: string }>(`/ordenes/${id}/recepcion`, {
        items,
        cerrar,
        confirmar_exceso: confirmar,
      });
      avisar(r.mensaje);
      setExceso(null);
      setCerrando(false);
      if (r.estado === 'RECIBIDA') navegar('/ordenes');
      else orden.recargar();
    } catch (e) {
      // Nunca dos ventanas a la vez: si llegó de más, queda sólo la pregunta del exceso, que al confirmarse
      // termina lo que estaba en curso (también cerrar la orden).
      setCerrando(false);
      if (e instanceof ErrorApi && e.status === 409 && Array.isArray(e.datos.exceso)) {
        setExceso({ lista: e.datos.exceso as Exceso[], reintentar: () => registrar(items, cerrar, true) });
      } else {
        setError(mensajeDe(e));
      }
    } finally {
      setOcupado(false);
    }
  }

  // Se usa después de revisar que no haya cantidades inválidas: acá ninguna es null.
  const ingresado = () => o.items.map((i) => ({ articulo_id: i.articulo_id, cantidad: cantidad(i.articulo_id) as number }));

  function registrarIngresado() {
    if (invalida) {
      setError('Revisá las cantidades: tienen que ser números enteros.');
      return;
    }
    const items = ingresado();
    if (!items.some((i) => i.cantidad > 0)) {
      setError('Ingresá qué llegó.');
      return;
    }
    registrar(items, false);
  }

  const llegoTodo = () =>
    registrar(
      o.items.map((i) => ({ articulo_id: i.articulo_id, cantidad: Math.max(0, i.pedida - i.recibida) })),
      false,
    );

  return (
    <>
      <div className="encabezado">
        <h1>
          Orden Nº {o.id} · {o.proveedor}
        </h1>
        <EtiquetaEstado estado={o.estado} />
      </div>
      <p className="subtitulo">
        La pidió {o.pidio} el {fechaCorta(o.creada_en)}
        {o.cerrada_en && ` · ${o.estado === 'CANCELADA' ? 'Cancelada' : 'Cerrada'} el ${fechaCorta(o.cerrada_en)}`}
      </p>

      <div className="tabla-caja">
        <table className="tabla tabla-media">
          <thead>
            <tr>
              <th>Artículo</th>
              <th>Código</th>
              <th className="num">Pedido</th>
              <th className="num">{pendiente ? 'Ya recibido' : 'Recibido'}</th>
              {pendiente ? (
                <>
                  <th className="num">Llegó ahora</th>
                  <th className="num">Sigue pendiente</th>
                </>
              ) : (
                esAdmin && <th className="num">Costo</th>
              )}
            </tr>
          </thead>
          <tbody>
            {o.items.map((i) => {
              const n = cantidad(i.articulo_id);
              const sigue = Math.max(0, i.pedida - i.recibida - (n ?? 0));
              return (
                <tr key={i.articulo_id}>
                  <td>{i.nombre}</td>
                  <td>{i.codigo || '—'}</td>
                  <td className="num">{i.pedida}</td>
                  <td className="num">{i.recibida}</td>
                  {pendiente ? (
                    <>
                      <td className="num">
                        <input
                          className="control control-chico control-numero"
                          style={{ width: 84 }}
                          inputMode="numeric"
                          value={llego[i.articulo_id] ?? ''}
                          placeholder="0"
                          aria-label={`Llegó ahora de ${i.nombre}`}
                          aria-invalid={n === null}
                          onChange={(e) => {
                            setLlego({ ...llego, [i.articulo_id]: e.target.value });
                            setError('');
                          }}
                        />
                      </td>
                      <td className="num">{sigue}</td>
                    </>
                  ) : (
                    esAdmin && <td className="num">{plata(i.costo) || '—'}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pendiente ? (
        <>
          <p className="nota">Lo que llegó suma al stock. Lo que no trajeron sigue pedido en esta orden.</p>
          <AvisoError mensaje={error} />
          <div className="pie-formulario">
            <div className="acciones">
              <button type="button" className="btn btn-amarillo" onClick={registrarIngresado} disabled={ocupado}>
                Registrar recepción
              </button>
              <button type="button" className="btn btn-borde" onClick={llegoTodo} disabled={ocupado}>
                Llegó todo
              </button>
              <button type="button" className="btn btn-suave" onClick={() => setCerrando(true)} disabled={ocupado}>
                Ya no lo espero
              </button>
            </div>
            <Link to={`/ordenes/${o.id}/editar`} className="btn-link">
              Modificar la orden
            </Link>
          </div>
        </>
      ) : (
        <Link to="/ordenes" className="btn btn-borde" style={{ alignSelf: 'flex-start' }}>
          Volver a Órdenes de Compra
        </Link>
      )}

      {cerrando && (
        <Confirmar
          titulo="¿Cerrar la orden sin esperar lo que falta?"
          textoSi="Cerrar la orden"
          textoNo="Seguir esperando"
          alConfirmar={() => {
            if (invalida) {
              setCerrando(false);
              setError('Revisá las cantidades: tienen que ser números enteros.');
              return;
            }
            return registrar(ingresado(), true);
          }}
          alCerrar={() => setCerrando(false)}
        >
          <p>Lo que hayas puesto en “Llegó ahora” suma al stock. Lo que falta deja de figurar como pedido y la orden queda RECIBIDA.</p>
        </Confirmar>
      )}

      {exceso && (
        <Modal titulo="Llegó más de lo pedido. ¿Está bien?" alCerrar={() => setExceso(null)}>
          <ul>
            {exceso.lista.map((x) => (
              <li key={x.nombre}>
                {x.nombre}: faltaban {x.pendiente} y llegaron {x.llego}
              </li>
            ))}
          </ul>
          <div className="modal-acciones">
            <button type="button" className="btn btn-amarillo" onClick={exceso.reintentar} disabled={ocupado}>
              Sí, registrar
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setExceso(null)} data-foco>
              Corregir
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
