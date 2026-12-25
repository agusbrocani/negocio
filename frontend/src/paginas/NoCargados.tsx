import { useState } from 'react';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { BuscadorArticulos } from '../componentes/BuscadorArticulos';
import { AvisoError, Cargando, ErrorCarga, Modal } from '../componentes/comunes';
import { articuloVacio, FormularioArticulo, type DatosArticulo } from '../componentes/FormularioArticulo';
import { cuando, leerNumero, numeroATexto, plata, precioTexto } from '../formato';
import type { Articulo } from '../tipos';

interface Item {
  id: number;
  descripcion: string;
  cantidad: number;
  precio: number;
  fecha: string;
  vendio: string;
}

type Accion = { tipo: 'vincular' | 'crear' | 'unico'; item: Item } | null;

// Regularizar Ítem No Cargado: lo vendido sin estar en el catálogo se vincula, se crea o queda como algo único.
export function NoCargados() {
  const avisar = useAvisar();
  const datos = useDatos<Item[]>('/no-cargados');
  const [accion, setAccion] = useState<Accion>(null);
  const [elegido, setElegido] = useState<Articulo | null>(null);
  const [costo, setCosto] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const abrir = (tipo: 'vincular' | 'crear' | 'unico', item: Item) => {
    setAccion({ tipo, item });
    setElegido(null);
    setCosto('');
    setError('');
  };

  async function enviar(ruta: string, cuerpo: unknown) {
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>(ruta, cuerpo);
      avisar(r.mensaje);
      setAccion(null);
      datos.recargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  async function crear(item: Item, d: DatosArticulo) {
    try {
      const r = await api.post<{ mensaje: string }>(`/no-cargados/${item.id}/crear`, d);
      avisar(r.mensaje);
      setAccion(null);
      datos.recargar();
    } catch (e) {
      throw new Error(mensajeDe(e));
    }
  }

  function marcarUnico(item: Item) {
    const c = costo.trim() ? leerNumero(costo) : null;
    if (costo.trim() && (c === null || c < 0)) {
      setError('El costo no es válido.');
      return;
    }
    enviar(`/no-cargados/${item.id}/unico`, { costo: c });
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Ítems No Cargados</h1>
          <p className="subtitulo">Se vendieron sin estar en el catálogo. Lo que elijas no cambia lo que se cobró.</p>
        </div>
      </div>
      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!datos.datos && !datos.error && <Cargando />}
      {datos.datos && datos.datos.length === 0 && <p className="vacio">No hay ítems para regularizar.</p>}
      {datos.datos?.map((it) => (
        <article key={it.id} className="tarjeta" style={{ gap: 12 }}>
          <div>
            <h2>{it.descripcion}</h2>
            <p className="subtitulo">
              {it.cantidad} a {plata(it.precio)} · {cuando(it.fecha)} · {it.vendio}
            </p>
          </div>
          <div className="acciones">
            <button type="button" className="btn btn-borde" onClick={() => abrir('vincular', it)}>
              Vincular a un artículo
            </button>
            <button type="button" className="btn btn-amarillo" onClick={() => abrir('crear', it)}>
              Crear artículo
            </button>
            <button type="button" className="btn btn-suave" onClick={() => abrir('unico', it)}>
              Fue algo único
            </button>
          </div>
        </article>
      ))}

      {accion?.tipo === 'vincular' && (
        <Modal titulo={`Vincular “${accion.item.descripcion}”`} alCerrar={() => setAccion(null)}>
          <p>Elegí el artículo que se vendió. Se descuenta del stock lo que se vendió y la venta toma su costo.</p>
          {elegido ? (
            <div className="aviso aviso-ok aviso-con-accion">
              <span>
                {elegido.nombre} · {precioTexto(elegido.precio)}
              </span>
              <button type="button" className="btn-link" onClick={() => setElegido(null)}>
                Cambiar
              </button>
            </div>
          ) : (
            <BuscadorArticulos etiqueta="Buscar artículo" autoFocus alElegir={setElegido} />
          )}
          <AvisoError mensaje={error} />
          <div className="modal-acciones">
            <button
              type="button"
              className="btn btn-amarillo"
              disabled={!elegido || ocupado}
              onClick={() => elegido && enviar(`/no-cargados/${accion.item.id}/vincular`, { articulo_id: elegido.id })}
            >
              Vincular
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setAccion(null)}>
              Cancelar
            </button>
          </div>
        </Modal>
      )}

      {accion?.tipo === 'crear' && (
        <Modal titulo={`Crear artículo con “${accion.item.descripcion}”`} alCerrar={() => setAccion(null)} ancho>
          <FormularioArticulo
            inicial={articuloVacio({ nombre: accion.item.descripcion, precio: numeroATexto(accion.item.precio) })}
            alGuardar={(d) => crear(accion.item, d)}
            textoGuardar="Crear artículo"
            notaStock="Poné lo que queda hoy: lo vendido ya no está."
            acciones={
              <button type="button" className="btn btn-borde" onClick={() => setAccion(null)}>
                Cancelar
              </button>
            }
          />
        </Modal>
      )}

      {accion?.tipo === 'unico' && (
        <Modal titulo={`“${accion.item.descripcion}” fue algo único`} alCerrar={() => setAccion(null)}>
          <p>No se crea ningún artículo. Si sabés cuánto te costó, ponelo para que la ganancia dé bien.</p>
          <AvisoError mensaje={error} />
          <label className="campo">
            <span className="rotulo">Costo (opcional)</span>
            <input
              className="control control-numero"
              inputMode="decimal"
              value={costo}
              onChange={(e) => {
                setCosto(e.target.value);
                setError('');
              }}
            />
            <span className="ayuda">Si lo dejás vacío, queda como vendido sin costo.</span>
          </label>
          <div className="modal-acciones">
            <button type="button" className="btn btn-amarillo" onClick={() => marcarUnico(accion.item)} disabled={ocupado}>
              Guardar
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setAccion(null)}>
              Cancelar
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
