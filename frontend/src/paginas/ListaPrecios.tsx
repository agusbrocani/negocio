import { useEffect, useRef, useState } from 'react';
import { api, ErrorApi, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, Cargando, Confirmar, ErrorCarga } from '../componentes/comunes';
import { cuando, plata, plural, precioTexto } from '../formato';
import type { CambioImportado, FilaNoUsada, Proveedor } from '../tipos';

interface Columnas {
  columnas: string[];
  filas: number;
  muestra: string[][];
}

interface Ultima {
  id: number;
  fecha: string;
  archivo: string;
  cambios: CambioImportado[];
  no_usados: number;
  proveedor: string;
  quien: string;
}

const sinAcentos = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Si el proveedor no tiene columnas recordadas, se adivinan por el nombre del encabezado.
function adivinar(columnas: string[], recordada: string | undefined, pistas: RegExp): string {
  if (recordada) {
    const i = columnas.indexOf(recordada);
    if (i >= 0) return String(i);
  }
  const i = columnas.findIndex((c) => pistas.test(sinAcentos(c)));
  return i >= 0 ? String(i) : '';
}

function TablaCambios({ cambios }: { cambios: CambioImportado[] }) {
  if (!cambios.length) return <p className="nota">Ningún precio cambió: los costos eran los mismos.</p>;
  return (
    <div className="tabla-caja" style={{ border: '1px solid var(--linea)' }}>
      <table className="tabla tabla-media">
        <thead>
          <tr>
            <th>Código</th>
            <th>Artículo</th>
            <th className="num">Costo antes</th>
            <th className="num">Costo ahora</th>
            <th className="num">Precio antes</th>
            <th className="num">Precio ahora</th>
          </tr>
        </thead>
        <tbody>
          {cambios.map((c) => (
            <tr key={c.articulo_id}>
              <td>{c.codigo}</td>
              <td>{c.nombre}</td>
              <td className="num">{plata(c.costo_antes) || '—'}</td>
              <td className="num">{plata(c.costo_despues)}</td>
              <td className="num">{precioTexto(c.precio_antes)}</td>
              <td className="num">{precioTexto(c.precio_despues)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablaNoUsadas({ filas }: { filas: FilaNoUsada[] }) {
  if (!filas.length) return null;
  return (
    <details>
      <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' }}>
        {plural(filas.length, 'fila no se usó', 'filas no se usaron')}
      </summary>
      <div className="tabla-caja" style={{ border: '1px solid var(--linea)', maxHeight: 360, overflowY: 'auto' }}>
        <table className="tabla tabla-media">
          <thead>
            <tr>
              <th className="num">Fila</th>
              <th>Código</th>
              <th>Descripción</th>
              <th>Por qué</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.fila}>
                <td className="num">{f.fila}</td>
                <td>{f.codigo}</td>
                <td>{f.descripcion}</td>
                <td>{f.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function ListaPrecios() {
  const avisar = useAvisar();
  const proveedores = useDatos<Proveedor[]>('/proveedores');
  const ultima = useDatos<Ultima | null>('/importaciones/ultima');
  const [proveedorId, setProveedorId] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [columnas, setColumnas] = useState<Columnas | null>(null);
  const [elegidas, setElegidas] = useState({ codigo: '', descripcion: '', costo: '' });
  const [error, setError] = useState('');
  const [noUsadasError, setNoUsadasError] = useState<FilaNoUsada[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<{ cambios: CambioImportado[]; noUsados: FilaNoUsada[] } | null>(null);
  const [deshaciendo, setDeshaciendo] = useState(false);
  const refArchivo = useRef<HTMLInputElement>(null);
  // Cuenta las lecturas: si se elige otro archivo (o se saca) mientras se lee uno, la respuesta vieja se descarta.
  const lecturaActual = useRef(0);

  const activos = (proveedores.datos ?? []).filter((p) => p.activo);
  const proveedor = activos.find((p) => String(p.id) === proveedorId);

  useEffect(() => {
    if (!proveedorId && activos[0]) setProveedorId(String(activos[0].id));
  }, [proveedorId, activos]);

  // Con el archivo leído y el proveedor elegido, se preseleccionan las columnas.
  useEffect(() => {
    if (!columnas) return;
    const r = proveedor?.columnas ?? undefined;
    setElegidas({
      codigo: adivinar(columnas.columnas, r?.codigo, /^(cod|codigo|art|articulo|sku|ref)/),
      descripcion: adivinar(columnas.columnas, r?.descripcion, /(desc|detalle|producto|nombre)/),
      costo: adivinar(columnas.columnas, r?.costo, /(costo|precio|neto|importe|lista)/),
    });
  }, [columnas, proveedor?.id]);

  async function leerArchivo(f: File | null) {
    const lectura = ++lecturaActual.current;
    const vigente = () => lectura === lecturaActual.current;
    setArchivo(f);
    setColumnas(null);
    setResultado(null);
    setError('');
    setNoUsadasError([]);
    if (!f) {
      setOcupado(false);
      return;
    }
    const datos = new FormData();
    datos.append('archivo', f);
    setOcupado(true);
    try {
      const leidas = await api.subir<Columnas>('/importaciones/columnas', datos);
      if (vigente()) setColumnas(leidas);
    } catch (e) {
      if (vigente()) setError(mensajeDe(e));
    } finally {
      if (vigente()) setOcupado(false);
    }
  }

  async function importar() {
    // El botón sólo se habilita con las columnas leídas, y leerArchivo sólo guarda las del archivo elegido: hay archivo.
    const elegido = archivo!;
    if (!elegidas.codigo || !elegidas.descripcion || !elegidas.costo) {
      setError('Elegí las columnas del código, la descripción y el costo.');
      return;
    }
    const datos = new FormData();
    datos.append('proveedor_id', proveedorId);
    datos.append('col_codigo', elegidas.codigo);
    datos.append('col_descripcion', elegidas.descripcion);
    datos.append('col_costo', elegidas.costo);
    datos.append('archivo', elegido);
    setOcupado(true);
    setError('');
    setNoUsadasError([]);
    try {
      const r = await api.subir<{ cambios: CambioImportado[]; noUsados: FilaNoUsada[]; mensaje: string }>('/importaciones', datos);
      avisar(`${r.mensaje}: ${r.cambios.length === 1 ? '1 precio cambió' : `${r.cambios.length} precios cambiaron`}`);
      setResultado({ cambios: r.cambios, noUsados: r.noUsados });
      setArchivo(null);
      setColumnas(null);
      if (refArchivo.current) refArchivo.current.value = '';
      ultima.recargar();
      proveedores.recargar();
    } catch (e) {
      setError(mensajeDe(e));
      if (e instanceof ErrorApi && Array.isArray(e.datos.noUsados)) setNoUsadasError(e.datos.noUsados as FilaNoUsada[]);
    } finally {
      setOcupado(false);
    }
  }

  async function deshacer(id: number) {
    try {
      const r = await api.post<{ mensaje: string }>(`/importaciones/${id}/deshacer`);
      avisar(r.mensaje);
      setResultado(null);
      ultima.recargar();
    } catch (e) {
      avisar(mensajeDe(e), 'error');
    } finally {
      setDeshaciendo(false);
    }
  }

  if (proveedores.error) return <ErrorCarga mensaje={proveedores.error} reintentar={proveedores.recargar} />;
  if (!proveedores.datos) return <Cargando />;

  const selectColumna = (campo: keyof typeof elegidas, etiqueta: string) => (
    <label className="campo">
      <span className="rotulo">{etiqueta}</span>
      <select className="control" value={elegidas[campo]} onChange={(e) => setElegidas({ ...elegidas, [campo]: e.target.value })}>
        <option value="">Elegí</option>
        {columnas?.columnas.map((c, i) => (
          <option key={i} value={i}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <h1>Importar Lista de Precios</h1>
      {activos.length === 0 ? (
        <p className="vacio">Primero hay que cargar un proveedor.</p>
      ) : (
        <div className="tarjeta">
          <div className="campos">
            <label className="campo">
              <span className="rotulo">Proveedor</span>
              <select className="control" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
                {activos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                    {p.ganancia !== null ? ` (ganancia ${p.ganancia} %)` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span className="rotulo">Archivo Excel</span>
              <input
                ref={refArchivo}
                className="control"
                style={{ paddingTop: 10 }}
                type="file"
                accept=".xlsx,.xls,.ods,.csv"
                onChange={(e) => leerArchivo(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          {columnas && (
            <>
              <div className="campos">
                {selectColumna('codigo', 'Columna del código')}
                {selectColumna('descripcion', 'Columna de la descripción')}
                {selectColumna('costo', 'Columna del costo')}
              </div>
              <p className="nota">
                La app recuerda las columnas de cada proveedor. El archivo tiene {plural(columnas.filas, 'fila', 'filas')}. El precio se
                recalcula con la ganancia de cada artículo o, si no tiene, con la del proveedor.
              </p>
              {columnas.muestra.length > 0 && (
                <div className="tabla-caja" style={{ border: '1px solid var(--linea)' }}>
                  <table className="tabla">
                    <caption className="oculto-visual">Primeras filas del archivo</caption>
                    <thead>
                      <tr>
                        {columnas.columnas.map((c, i) => (
                          <th key={i}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {columnas.muestra.map((f, i) => (
                        <tr key={i}>
                          {f.map((c, j) => (
                            <td key={j}>{c}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {ocupado && !columnas && <Cargando texto="Leyendo el archivo…" />}
          <AvisoError mensaje={error} />
          <TablaNoUsadas filas={noUsadasError} />
          <button type="button" className="btn btn-amarillo" style={{ alignSelf: 'flex-start' }} onClick={importar} disabled={ocupado || !columnas}>
            Importar Lista de Precios
          </button>
        </div>
      )}

      {resultado && (
        <div className="tarjeta">
          <h2>Resultado</h2>
          <TablaCambios cambios={resultado.cambios} />
          <TablaNoUsadas filas={resultado.noUsados} />
        </div>
      )}

      {ultima.datos && (
        <div className="tarjeta">
          <div className="encabezado">
            <div>
              <h2>Última importación</h2>
              <p className="subtitulo">
                {cuando(ultima.datos.fecha)} · {ultima.datos.quien} · {ultima.datos.proveedor} ·{' '}
                {ultima.datos.cambios.length === 1 ? '1 precio cambió' : `${ultima.datos.cambios.length} precios cambiaron`}
              </p>
            </div>
            <button type="button" className="btn btn-borde" onClick={() => setDeshaciendo(true)}>
              Deshacer importación
            </button>
          </div>
          {!resultado && <TablaCambios cambios={ultima.datos.cambios} />}
        </div>
      )}

      {deshaciendo && ultima.datos && (
        <Confirmar
          titulo="¿Deshacer la última importación?"
          textoSi="Deshacer importación"
          textoNo="Volver"
          peligro
          alConfirmar={() => deshacer(ultima.datos!.id)}
          alCerrar={() => setDeshaciendo(false)}
        >
          <p>
            {ultima.datos.cambios.length === 1
              ? `El artículo que cambió con la lista de ${ultima.datos.proveedor} vuelve al costo y al precio que tenía antes.`
              : `Los ${ultima.datos.cambios.length} artículos que cambiaron con la lista de ${ultima.datos.proveedor} vuelven al costo y al precio que tenían antes.`}
          </p>
        </Confirmar>
      )}
    </>
  );
}
