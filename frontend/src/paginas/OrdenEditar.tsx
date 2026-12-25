import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { BuscadorArticulos } from '../componentes/BuscadorArticulos';
import { AvisoError, Cargando, Confirmar, ErrorCarga, useDemorado } from '../componentes/comunes';
import { copiarTexto, leerEntero, plata } from '../formato';
import { useSesion } from '../sesion';
import type { Faltante, OrdenDetalle, Proveedor } from '../tipos';

interface Fila {
  articulo_id: number;
  nombre: string;
  codigo: string;
  stock: number | null;
  minimo: number | null;
  ya: number | null;
  pedir: string;
}

// Nueva orden de compra (con los faltantes del proveedor ya cargados) y modificar una orden pendiente.
export function OrdenEditar() {
  const { id } = useParams();
  const nueva = !id;
  const { negocio } = useSesion();
  const navegar = useNavigate();
  const avisar = useAvisar();
  const proveedores = useDatos<Proveedor[]>(nueva ? '/proveedores' : null);
  const orden = useDatos<OrdenDetalle>(nueva ? null : `/ordenes/${id}`);
  const [proveedorId, setProveedorId] = useState('');
  const faltantes = useDatos<Faltante[]>(nueva && proveedorId ? `/ordenes/faltantes?proveedor_id=${proveedorId}` : null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  // Llegaron los faltantes del proveedor elegido y no había ninguno. Se borra al cambiar de proveedor.
  const [sinFaltantes, setSinFaltantes] = useState(false);
  const [estimado, setEstimado] = useState({ total: 0, sin_costo: false });

  const activos = (proveedores.datos ?? []).filter((p) => p.activo);

  useEffect(() => {
    if (nueva && !proveedorId && activos[0]) setProveedorId(String(activos[0].id));
  }, [nueva, proveedorId, activos]);

  useEffect(() => {
    if (!faltantes.datos) return;
    const lista: Fila[] = faltantes.datos.map((f) => ({
      articulo_id: f.articulo_id,
      nombre: f.nombre,
      codigo: f.codigo,
      stock: f.stock,
      minimo: f.minimo,
      ya: f.ya_pedido,
      pedir: String(f.sugerida),
    }));
    // Lo que se agregó a mano mientras llegaban los faltantes no se pierde: si también falta, queda una sola fila
    // con la cantidad que se puso; si no, va después de los faltantes.
    setFilas((actuales) => [
      ...lista.map((f) => {
        const puesta = actuales.find((a) => a.articulo_id === f.articulo_id);
        return puesta ? { ...f, pedir: puesta.pedir } : f;
      }),
      ...actuales.filter((a) => !lista.some((f) => f.articulo_id === a.articulo_id)),
    ]);
    setSinFaltantes(lista.length === 0);
  }, [faltantes.datos]);

  useEffect(() => {
    if (!orden.datos) return;
    setFilas(
      orden.datos.items.map((i) => ({
        articulo_id: i.articulo_id,
        nombre: i.nombre,
        codigo: i.codigo,
        stock: i.stock,
        minimo: i.minimo,
        ya: i.recibida,
        pedir: String(i.pedida),
      })),
    );
  }, [orden.datos]);

  const cantidades = filas.map((f) => leerEntero(f.pedir));
  const invalida = cantidades.some((n) => n === null || n < 0);
  const pedidas = filas.map((f, i) => ({ ...f, n: cantidades[i] ?? 0 })).filter((f) => f.n > 0);

  // El total estimado lo calcula la API (también para lo agregado a mano): el Vendedor no recibe el costo de cada
  // artículo. Se pide un momento después del último cambio de cantidades.
  const pedido = useDemorado(JSON.stringify(pedidas.map((f) => ({ articulo_id: f.articulo_id, cantidad: f.n }))));
  useEffect(() => {
    const items: { articulo_id: number; cantidad: number }[] = JSON.parse(pedido);
    if (!items.length) {
      setEstimado({ total: 0, sin_costo: false });
      return;
    }
    let vigente = true;
    api.post<{ total: number; sin_costo: boolean }>('/ordenes/total-estimado', { items }).then(
      (r) => {
        if (vigente) setEstimado(r);
      },
      // Si no se pudo calcular, queda el último total: es sólo una estimación.
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [pedido]);
  const textoPedido = `Hola, te paso un pedido de ${negocio}:\n` + pedidas.map((f) => `${f.codigo || f.nombre} × ${f.n}`).join('\n');

  async function guardar() {
    if (invalida) {
      setError('Revisá las cantidades: tienen que ser números enteros.');
      return;
    }
    if (!pedidas.length) {
      setError('Agregá al menos un artículo.');
      return;
    }
    // Acá ninguna cantidad es null: si había alguna inválida, ya cortó arriba.
    const items = filas.map((f, i) => ({ articulo_id: f.articulo_id, cantidad: cantidades[i] as number }));
    setOcupado(true);
    try {
      const r = nueva
        ? await api.post<{ id: number; mensaje: string }>('/ordenes', { proveedor_id: Number(proveedorId), items })
        : await api.put<{ id: number; mensaje: string }>(`/ordenes/${id}`, { items });
      avisar(r.mensaje);
      navegar('/ordenes');
    } catch (e) {
      setError(mensajeDe(e));
      setOcupado(false);
    }
  }

  async function cancelarOrden() {
    try {
      const r = await api.post<{ mensaje: string }>(`/ordenes/${id}/cancelar`);
      avisar(r.mensaje);
      navegar('/ordenes');
    } catch (e) {
      setCancelando(false);
      avisar(mensajeDe(e), 'error');
    }
  }

  const carga = nueva ? proveedores : orden;
  if (carga.error) return <ErrorCarga mensaje={carga.error} reintentar={carga.recargar} />;
  if (!carga.datos) return <Cargando />;
  if (!nueva && orden.datos && orden.datos.estado !== 'PENDIENTE') {
    return (
      <div className="vacio">
        Esta orden ya no está pendiente: no se puede modificar. <Link to={`/ordenes/${id}`}>Ver la orden</Link>
      </div>
    );
  }
  if (nueva && activos.length === 0) {
    return (
      <>
        <h1>Nueva orden de compra</h1>
        <p className="vacio">Primero hay que cargar un proveedor.</p>
      </>
    );
  }

  // El proveedor de la orden; si es nueva (no hay orden), el elegido.
  const provId = orden.datos?.proveedor_id ?? Number(proveedorId);
  return (
    <>
      <div className="encabezado">
        <h1>{nueva ? 'Nueva orden de compra' : `Orden Nº ${id} · ${orden.datos?.proveedor}`}</h1>
      </div>
      <div className="tarjeta">
        {nueva && (
          <label className="campo" style={{ maxWidth: 420 }}>
            <span className="rotulo">Proveedor</span>
            <select
              className="control"
              value={proveedorId}
              onChange={(e) => {
                // Lo cargado y lo buscado eran del proveedor anterior.
                setProveedorId(e.target.value);
                setFilas([]);
                setSinFaltantes(false);
                setAgregando(false);
                setError('');
              }}
            >
              {activos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        {nueva && faltantes.cargando && <Cargando texto="Buscando lo que falta…" />}
        {nueva && sinFaltantes && filas.length === 0 && (
          <p className="nota">A este proveedor no le falta pedir nada. Podés agregar artículos igual.</p>
        )}
        {filas.length > 0 && (
          <div className="tabla-caja" style={{ border: '1px solid var(--linea)' }}>
            <table className="tabla tabla-media">
              <thead>
                <tr>
                  <th>Artículo</th>
                  <th>Código</th>
                  <th className="num">Stock</th>
                  <th className="num">Mínimo</th>
                  <th className="num">{nueva ? 'Ya pedido' : 'Ya recibido'}</th>
                  <th className="num">Pedir</th>
                  <th className="accion">
                    <span className="oculto-visual">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f, i) => (
                  <tr key={f.articulo_id}>
                    <td>{f.nombre}</td>
                    <td>{f.codigo || '—'}</td>
                    <td className="num">{f.stock ?? '—'}</td>
                    <td className="num">{f.minimo ?? '—'}</td>
                    <td className="num">{f.ya ?? '—'}</td>
                    <td className="num">
                      <input
                        className="control control-chico control-numero"
                        style={{ width: 84 }}
                        inputMode="numeric"
                        value={f.pedir}
                        aria-label={`Cantidad a pedir de ${f.nombre}`}
                        aria-invalid={cantidades[i] === null}
                        onChange={(e) => {
                          setFilas(filas.map((x, j) => (j === i ? { ...x, pedir: e.target.value } : x)));
                          setError('');
                        }}
                      />
                    </td>
                    <td className="accion">
                      <button type="button" className="btn-link" onClick={() => setFilas(filas.filter((_, j) => j !== i))}>
                        Quitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {agregando ? (
          <BuscadorArticulos
            etiqueta="Buscar artículo para agregar"
            autoFocus
            parametros={`productos=1&proveedor_id=${provId}`}
            filtrar={(a) => !filas.some((f) => f.articulo_id === a.id)}
            detalle={(a) => (a.codigo_proveedor ? `Su código: ${a.codigo_proveedor}` : `Stock ${a.stock ?? 0}`)}
            alElegir={(a) => {
              setFilas([
                ...filas,
                {
                  articulo_id: a.id,
                  nombre: a.nombre,
                  codigo: a.codigo_proveedor ?? a.codigo ?? '',
                  stock: a.stock,
                  minimo: a.minimo,
                  ya: null,
                  pedir: '1',
                },
              ]);
              setAgregando(false);
            }}
          />
        ) : (
          <button type="button" className="btn btn-suave" style={{ alignSelf: 'flex-start' }} onClick={() => setAgregando(true)}>
            Agregar otro artículo
          </button>
        )}
      </div>

      {pedidas.length > 0 && (
        <div className="tarjeta">
          <div className="encabezado">
            <h2>Pedido para mandar</h2>
            <button
              type="button"
              className="btn btn-borde"
              onClick={() => {
                if (copiarTexto(textoPedido)) avisar('Pedido copiado. Pegalo en el mensaje al proveedor.');
                else avisar('No se pudo copiar. Seleccioná el texto y copialo a mano.', 'error');
              }}
            >
              Copiar pedido
            </button>
          </div>
          <pre className="pedido-texto">{textoPedido}</pre>
          <p>
            <strong>Total estimado {plata(estimado.total)}</strong>
            {estimado.sin_costo && <span className="nota"> · sin contar los artículos que no tienen costo cargado</span>}
          </p>
        </div>
      )}

      <AvisoError mensaje={error} />
      <div className="pie-formulario">
        <div className="acciones">
          <button type="button" className="btn btn-amarillo" onClick={guardar} disabled={ocupado}>
            Guardar orden
          </button>
          <Link to="/ordenes" className="btn btn-borde">
            Cancelar
          </Link>
          <span className="nota">Queda PENDIENTE hasta que llegue la mercadería.</span>
        </div>
        {!nueva && (
          <button type="button" className="btn btn-peligro" onClick={() => setCancelando(true)}>
            Cancelar orden
          </button>
        )}
      </div>

      {cancelando && (
        <Confirmar
          titulo={`¿Cancelar la orden Nº ${id}?`}
          textoSi="Cancelar orden"
          textoNo="No cancelar"
          peligro
          alConfirmar={cancelarOrden}
          alCerrar={() => setCancelando(false)}
        >
          <p>Lo que ya llegó queda en el stock. Lo que faltaba deja de figurar como pedido.</p>
        </Confirmar>
      )}
    </>
  );
}
