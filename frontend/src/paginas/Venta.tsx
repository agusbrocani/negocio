import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { Cobro } from '../componentes/Cobro';
import { AvisoError } from '../componentes/comunes';
import { leerNumero, plata, precioTexto } from '../formato';
import type { Articulo, Pago } from '../tipos';
import { precioDe, useVentaActual, type Renglon } from '../ventaActual';

type Pedido = { tipo: 'no-cargado' } | { tipo: 'precio'; articulo: Articulo } | null;

function notaDe(r: Renglon): string {
  const notas: string[] = [];
  if (r.articulo_id === null) notas.push('Ítem no cargado');
  if (r.tipo === 'Producto' && r.stock !== null && r.cantidad > r.stock) notas.push('Figura sin stock');
  const p = precioDe(r);
  if (r.precioLista !== null && p !== null && Math.abs(p - r.precioLista) > 0.009) notas.push(`Precio de lista: ${plata(r.precioLista)}`);
  return notas.join(' · ');
}

export function Venta() {
  const venta = useVentaActual();
  const avisar = useAvisar();
  const botones = useDatos<Articulo[]>('/articulos/botones');
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<{ q: string; lista: Articulo[] } | null>(null);
  const [pedido, setPedido] = useState<Pedido>(null);
  const [descripcion, setDescripcion] = useState('');
  const [precio, setPrecio] = useState('');
  const [errorPedido, setErrorPedido] = useState('');
  const [cobrando, setCobrando] = useState(false);
  // Cambia con cada venta terminada (cobrada o cancelada): el cobro vuelve a un solo medio y sin montos.
  const [ventas, setVentas] = useState(0);
  const refBusca = useRef<HTMLInputElement>(null);
  const refPrecio = useRef<HTMLInputElement>(null);

  const q = busca.trim();
  const buscar = (texto: string, senal?: AbortSignal) =>
    api.get<Articulo[]>(`/articulos/buscar?q=${encodeURIComponent(texto)}&limite=24`, senal);

  useEffect(() => {
    if (!q) {
      setResultados(null);
      return;
    }
    const control = new AbortController();
    const t = window.setTimeout(() => {
      buscar(q, control.signal).then(
        (lista) => setResultados({ q, lista }),
        () => undefined,
      );
    }, 180);
    return () => {
      window.clearTimeout(t);
      control.abort();
    };
  }, [q]);

  useEffect(() => {
    if (pedido) refPrecio.current?.focus();
  }, [pedido]);

  function volverAlBuscador() {
    setBusca('');
    setPedido(null);
    refBusca.current?.focus();
  }

  function elegir(a: Articulo) {
    if (a.precio == null) {
      setPedido({ tipo: 'precio', articulo: a });
      setPrecio('');
      setErrorPedido('');
      return;
    }
    venta.agregarArticulo(a);
    volverAlBuscador();
  }

  // Enter en el buscador: lo que coincide justo se agrega (así funciona el lector de códigos de barras).
  async function alEnter(e: FormEvent) {
    e.preventDefault();
    if (!q) return;
    let lista = resultados && resultados.q === q ? resultados.lista : null;
    if (!lista) {
      try {
        lista = await buscar(q);
      } catch (err) {
        avisar(mensajeDe(err), 'error');
        return;
      }
      setResultados({ q, lista });
    }
    const exacto = lista.find((a) => a.exacto);
    if (exacto) elegir(exacto);
    else if (lista.length === 1 && lista[0]) elegir(lista[0]);
    else if (lista.length === 0) {
      setPedido({ tipo: 'no-cargado' });
      setDescripcion(q);
      setPrecio('');
      setErrorPedido('');
    }
  }

  function agregarPedido(e: FormEvent) {
    e.preventDefault();
    const p = leerNumero(precio);
    if (pedido?.tipo === 'no-cargado' && !descripcion.trim()) {
      setErrorPedido('Ingresá la descripción.');
      return;
    }
    if (p === null || p <= 0) {
      setErrorPedido('Ingresá un precio mayor que cero.');
      return;
    }
    if (pedido?.tipo === 'precio') venta.agregarArticulo(pedido.articulo, p);
    else venta.agregarNoCargado(descripcion.trim(), p);
    volverAlBuscador();
  }

  async function cobrar(pagos: Pago[]) {
    setCobrando(true);
    try {
      const r = await api.post<{ mensaje: string }>('/ventas', {
        items: venta.renglones.map((x) => ({
          articulo_id: x.articulo_id,
          descripcion: x.descripcion,
          cantidad: x.cantidad,
          precio: precioDe(x),
        })),
        pagos,
      });
      avisar(r.mensaje);
      venta.vaciar();
      setVentas((n) => n + 1);
      botones.recargar();
      volverAlBuscador();
    } catch (err) {
      avisar(mensajeDe(err), 'error');
    } finally {
      setCobrando(false);
    }
  }

  function cancelar() {
    venta.vaciar();
    setVentas((n) => n + 1);
  }

  const mostrando = q ? (resultados && resultados.q === q ? resultados.lista : null) : (botones.datos ?? null);
  let titulo = 'Lo más vendido';
  if (q) titulo = `Resultados para “${q}”`;

  return (
    <div className="venta">
      <section className="venta-catalogo">
        <h1>Registrar Venta</h1>
        <form className="campo venta-buscar" onSubmit={alEnter} role="search">
          <label htmlFor="buscar-venta">Buscar por nombre, código o código de barras</label>
          <input
            id="buscar-venta"
            ref={refBusca}
            className="control"
            type="search"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              if (pedido?.tipo === 'no-cargado') setPedido(null);
            }}
            autoFocus
            autoComplete="off"
          />
        </form>

        {pedido && (
          <form className="pide-precio" onSubmit={agregarPedido} onKeyDown={(e) => e.key === 'Escape' && volverAlBuscador()}>
            <h2>
              {pedido.tipo === 'no-cargado'
                ? 'No está cargado. Ingresá el precio para venderlo igual'
                : pedido.articulo.tipo === 'Servicio'
                  ? `Ingresá el precio de este trabajo: ${pedido.articulo.nombre}`
                  : `${pedido.articulo.nombre} no tiene precio. Ingresá el precio para venderlo`}
            </h2>
            <AvisoError mensaje={errorPedido} />
            <div className="fila">
              {pedido.tipo === 'no-cargado' && (
                <label className="campo campo-ancho">
                  <span className="rotulo">Descripción</span>
                  <input className="control" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={200} />
                </label>
              )}
              <label className="campo campo-chico">
                <span className="rotulo">Precio</span>
                <input
                  ref={refPrecio}
                  className="control control-numero"
                  inputMode="decimal"
                  value={precio}
                  onChange={(e) => {
                    setPrecio(e.target.value);
                    setErrorPedido('');
                  }}
                />
              </label>
              <button type="submit" className="btn">
                Agregar a la venta
              </button>
              <button type="button" className="btn-link" onClick={volverAlBuscador}>
                Cancelar
              </button>
            </div>
          </form>
        )}

        <h2>{titulo}</h2>
        {q && mostrando && mostrando.length === 0 && (
          <p className="aviso aviso-alerta">No hay ningún artículo con “{q}”. Apretá Enter para venderlo igual.</p>
        )}
        {!q && botones.error && <AvisoError mensaje={botones.error} />}
        {!q && botones.datos && botones.datos.length === 0 && (
          <p className="nota">Todavía no hay artículos con botón. Marcá “Botón en Registrar Venta” en los artículos que más se venden.</p>
        )}
        <div className="botones-articulos">
          {(mostrando ?? []).map((a) => (
            <button key={a.id} type="button" className="boton-articulo" onClick={() => elegir(a)}>
              <span className="nombre">{a.nombre}</span>
              <span className="pie">
                <span>{precioTexto(a.precio)}</span>
                <span className="codigo">{a.codigo}</span>
              </span>
              {a.tipo === 'Producto' && a.stock !== null && a.stock <= 0 && <span className="sin-stock">Sin stock</span>}
            </button>
          ))}
        </div>
      </section>

      <aside className="venta-panel" aria-label="Venta actual">
        <h2>Venta actual</h2>
        {venta.renglones.length === 0 ? (
          <p className="nota">Tocá un botón o buscá un artículo para empezar.</p>
        ) : (
          <div>
            {venta.renglones.map((r) => {
              const p = precioDe(r);
              const nota = notaDe(r);
              return (
                <div key={r.clave} className="renglon">
                  <div className="renglon-cabeza">
                    <span>{r.descripcion}</span>
                    <button type="button" className="btn-link" onClick={() => venta.quitar(r.clave)}>
                      Quitar
                    </button>
                  </div>
                  {nota && <p className="renglon-nota">{nota}</p>}
                  <div className="renglon-cuerpo">
                    <button
                      type="button"
                      className="cantidad-btn"
                      onClick={() => venta.sumar(r.clave, -1)}
                      disabled={r.cantidad <= 1}
                      aria-label={`Uno menos de ${r.descripcion}`}
                    >
                      −
                    </button>
                    <span className="cantidad" aria-label="Cantidad">
                      {r.cantidad}
                    </span>
                    <button type="button" className="cantidad-btn" onClick={() => venta.sumar(r.clave, 1)} aria-label={`Uno más de ${r.descripcion}`}>
                      +
                    </button>
                    <input
                      className="control"
                      inputMode="decimal"
                      value={r.precioTexto}
                      onChange={(e) => venta.cambiarPrecio(r.clave, e.target.value)}
                      aria-label={`Precio de ${r.descripcion}`}
                      aria-invalid={p === null || p <= 0}
                    />
                    <span className="subtotal">{p !== null && p > 0 ? plata(p * r.cantidad) : '—'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="total">
          <span>Total</span>
          <span className="monto">{plata(venta.total)}</span>
        </div>
        {!venta.preciosValidos && <p className="aviso aviso-error">Revisá los precios: cada ítem tiene que tener un precio mayor que cero.</p>}
        <Cobro key={ventas} total={venta.total} alCobrar={cobrar} deshabilitado={cobrando || !venta.renglones.length || !venta.preciosValidos} />
        {venta.renglones.length > 0 && (
          <button type="button" className="btn btn-suave" onClick={cancelar} disabled={cobrando}>
            Cancelar
          </button>
        )}
      </aside>
    </div>
  );
}
