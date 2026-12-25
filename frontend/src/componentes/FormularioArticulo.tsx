import { useState, type FormEvent, type ReactNode } from 'react';
import { useDatos } from '../api';
import { leerEntero, leerNumero, numeroATexto, redondear2 } from '../formato';
import type { ArticuloCompleto, Proveedor, TipoArticulo } from '../tipos';
import { BuscadorArticulos } from './BuscadorArticulos';
import { AvisoError } from './comunes';

export interface DatosArticulo {
  nombre: string;
  tipo: TipoArticulo;
  codigo: string | null;
  codigo_barras: string | null;
  boton: boolean;
  costo: number | null;
  ganancia: number | null;
  precio: number | null;
  stock: number;
  minimo: number;
  descuenta_de_id: number | null;
  proveedores: { proveedor_id: number; codigo: string }[];
}

export interface EstadoArticulo {
  nombre: string;
  tipo: TipoArticulo;
  codigo: string;
  codigo_barras: string;
  boton: boolean;
  costo: string;
  ganancia: string;
  precio: string;
  stock: string;
  minimo: string;
  descuenta: { id: number; nombre: string } | null;
  proveedores: { proveedor_id: string; codigo: string }[];
}

export const articuloVacio = (parcial: Partial<EstadoArticulo> = {}): EstadoArticulo => ({
  nombre: '',
  tipo: 'Producto',
  codigo: '',
  codigo_barras: '',
  boton: false,
  costo: '',
  ganancia: '',
  precio: '',
  stock: '0',
  minimo: '0',
  descuenta: null,
  proveedores: [],
  ...parcial,
});

export function estadoDesde(a: ArticuloCompleto): EstadoArticulo {
  return {
    nombre: a.nombre,
    tipo: a.tipo,
    codigo: a.codigo ?? '',
    codigo_barras: a.codigo_barras ?? '',
    boton: a.boton,
    costo: numeroATexto(a.costo),
    ganancia: numeroATexto(a.ganancia),
    precio: numeroATexto(a.precio),
    stock: String(a.stock),
    minimo: String(a.minimo),
    descuenta: a.descuenta_de_id ? { id: a.descuenta_de_id, nombre: a.descuenta_de_nombre ?? '' } : null,
    proveedores: a.proveedores.map((p) => ({ proveedor_id: String(p.proveedor_id), codigo: p.codigo })),
  };
}

interface Props {
  inicial: EstadoArticulo;
  idArticulo?: number;
  alGuardar: (d: DatosArticulo) => Promise<void>;
  textoGuardar?: string;
  acciones?: ReactNode;
  notaStock?: string;
}

// Alta y modificación de artículos. Costo, ganancia y precio se recalculan entre sí.
export function FormularioArticulo({ inicial, idArticulo, alGuardar, textoGuardar = 'Guardar', acciones, notaStock }: Props) {
  const proveedores = useDatos<Proveedor[]>('/proveedores');
  const [f, setF] = useState(inicial);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [eligiendoBase, setEligiendoBase] = useState(false);

  const poner = (cambios: Partial<EstadoArticulo>) => {
    setF((x) => ({ ...x, ...cambios }));
    setError('');
  };

  const precioCon = (costo: string, ganancia: string) => {
    const c = leerNumero(costo);
    const g = leerNumero(ganancia);
    return c !== null && c > 0 && g !== null ? numeroATexto(Math.round(c * (1 + g / 100))) : null;
  };

  function cambiarCosto(costo: string) {
    const precio = precioCon(costo, f.ganancia);
    poner(precio !== null ? { costo, precio } : { costo });
  }
  function cambiarGanancia(ganancia: string) {
    const precio = precioCon(f.costo, ganancia);
    poner(precio !== null ? { ganancia, precio } : { ganancia });
  }
  function cambiarPrecio(precio: string) {
    const c = leerNumero(f.costo);
    const p = leerNumero(precio);
    poner(c !== null && c > 0 && p !== null && p > 0 ? { precio, ganancia: numeroATexto(redondear2((p / c - 1) * 100)) } : { precio });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const num = (t: string) => (t.trim() ? leerNumero(t) : null);
    const costo = num(f.costo);
    const ganancia = num(f.ganancia);
    const precio = num(f.precio);
    const esProducto = f.tipo === 'Producto';
    const stock = esProducto && !f.descuenta ? leerEntero(f.stock) : 0;
    const minimo = esProducto && !f.descuenta ? leerEntero(f.minimo) : 0;
    if (!f.nombre.trim()) return setError('Ingresá el nombre.');
    if (f.costo.trim() && (costo === null || costo < 0)) return setError('El costo no es válido.');
    if (f.ganancia.trim() && ganancia === null) return setError('La ganancia no es válida.');
    if (f.precio.trim() && (precio === null || precio <= 0)) return setError('El precio tiene que ser mayor que cero.');
    if (stock === null) return setError('El stock tiene que ser un número entero.');
    if (minimo === null || minimo < 0) return setError('El mínimo tiene que ser un número entero, cero o más.');
    const provs = f.proveedores.filter((p) => p.proveedor_id);
    if (provs.some((p) => !p.codigo.trim())) return setError('Ingresá el código de cada proveedor.');
    setError('');
    setOcupado(true);
    try {
      await alGuardar({
        nombre: f.nombre,
        tipo: f.tipo,
        codigo: f.codigo.trim() || null,
        codigo_barras: f.codigo_barras.trim() || null,
        boton: f.boton,
        costo,
        ganancia,
        precio,
        stock,
        minimo,
        descuenta_de_id: esProducto && f.descuenta ? f.descuenta.id : null,
        proveedores: provs.map((p) => ({ proveedor_id: Number(p.proveedor_id), codigo: p.codigo.trim() })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo salió mal. Probá de nuevo.');
    } finally {
      setOcupado(false);
    }
  }

  const listaProveedores = proveedores.datos ?? [];
  const esProducto = f.tipo === 'Producto';

  return (
    <form className="tarjeta" onSubmit={guardar} noValidate>
      <div className="campos">
        <label className="campo campo-ancho">
          <span className="rotulo">Nombre</span>
          <input className="control" value={f.nombre} onChange={(e) => poner({ nombre: e.target.value })} autoFocus={!idArticulo} />
        </label>
        <label className="campo campo-chico">
          <span className="rotulo">Tipo</span>
          <select className="control" value={f.tipo} onChange={(e) => poner({ tipo: e.target.value as TipoArticulo })}>
            <option>Producto</option>
            <option>Servicio</option>
          </select>
        </label>
      </div>
      <div className="campos">
        <label className="campo campo-chico">
          <span className="rotulo">Código corto</span>
          <input className="control" value={f.codigo} onChange={(e) => poner({ codigo: e.target.value })} />
        </label>
        <label className="campo">
          <span className="rotulo">Código de barras</span>
          <input className="control" value={f.codigo_barras} onChange={(e) => poner({ codigo_barras: e.target.value })} />
        </label>
        <label className="campo campo-chico">
          <span className="rotulo">Botón en Registrar Venta</span>
          <select className="control" value={f.boton ? 'Sí' : 'No'} onChange={(e) => poner({ boton: e.target.value === 'Sí' })}>
            <option>Sí</option>
            <option>No</option>
          </select>
        </label>
      </div>
      <div className="campos">
        <label className="campo campo-chico">
          <span className="rotulo">Costo</span>
          <input className="control control-numero" inputMode="decimal" value={f.costo} onChange={(e) => cambiarCosto(e.target.value)} />
        </label>
        <label className="campo campo-chico">
          <span className="rotulo">Ganancia (%)</span>
          <input className="control control-numero" inputMode="decimal" value={f.ganancia} onChange={(e) => cambiarGanancia(e.target.value)} />
        </label>
        <label className="campo campo-chico">
          <span className="rotulo">Precio</span>
          <input className="control control-numero" inputMode="decimal" value={f.precio} onChange={(e) => cambiarPrecio(e.target.value)} />
          <span className="ayuda">Vacío: se pide en cada venta.</span>
        </label>
      </div>

      {esProducto && (
        <>
          {!f.descuenta && (
            <div className="campos">
              <label className="campo campo-chico">
                <span className="rotulo">Stock</span>
                <input className="control control-numero" inputMode="numeric" value={f.stock} onChange={(e) => poner({ stock: e.target.value })} />
                {notaStock && <span className="ayuda">{notaStock}</span>}
              </label>
              <label className="campo campo-chico">
                <span className="rotulo">Mínimo</span>
                <input className="control control-numero" inputMode="numeric" value={f.minimo} onChange={(e) => poner({ minimo: e.target.value })} />
                <span className="ayuda">Si baja de acá, aparece en faltantes.</span>
              </label>
              <div className="campo" />
            </div>
          )}
          <div className="campo">
            <span className="rotulo">Descuenta de otro artículo</span>
            {f.descuenta ? (
              <div className="acciones">
                <span>
                  Descuenta de <strong>{f.descuenta.nombre}</strong>: usa su stock y su mínimo.
                </span>
                <button type="button" className="btn-link" onClick={() => poner({ descuenta: null })}>
                  Quitar
                </button>
              </div>
            ) : eligiendoBase ? (
              <BuscadorArticulos
                etiqueta="Buscar la llave virgen"
                autoFocus
                parametros="productos=1"
                filtrar={(a) => a.id !== idArticulo}
                detalle={(a) => `Stock ${a.stock ?? 0}`}
                alElegir={(a) => {
                  poner({ descuenta: { id: a.id, nombre: a.nombre } });
                  setEligiendoBase(false);
                }}
              />
            ) : (
              <div className="acciones">
                <button type="button" className="btn btn-suave btn-chico" onClick={() => setEligiendoBase(true)}>
                  Elegir artículo
                </button>
                <span className="ayuda">Para copias: qué llave virgen gasta.</span>
              </div>
            )}
          </div>
        </>
      )}

      <div className="columna">
        <h2>Proveedores</h2>
        {f.proveedores.length === 0 && <p className="nota">Sin proveedores. Hace falta para pedirlo en una orden y para importar su lista de precios.</p>}
        {f.proveedores.map((p, i) => (
          <div key={i} className="campos" style={{ alignItems: 'flex-end' }}>
            <label className="campo">
              <span className="rotulo">Proveedor</span>
              <select
                className="control"
                value={p.proveedor_id}
                onChange={(e) => poner({ proveedores: f.proveedores.map((x, j) => (j === i ? { ...x, proveedor_id: e.target.value } : x)) })}
              >
                <option value="">Elegí</option>
                {listaProveedores
                  .filter((x) => x.activo || String(x.id) === p.proveedor_id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <label className="campo">
              <span className="rotulo">Su código</span>
              <input
                className="control"
                value={p.codigo}
                onChange={(e) => poner({ proveedores: f.proveedores.map((x, j) => (j === i ? { ...x, codigo: e.target.value } : x)) })}
              />
            </label>
            <button
              type="button"
              className="btn btn-suave"
              style={{ flex: '0 0 auto' }}
              onClick={() => poner({ proveedores: f.proveedores.filter((_, j) => j !== i) })}
            >
              Quitar
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-suave"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => poner({ proveedores: [...f.proveedores, { proveedor_id: '', codigo: '' }] })}
        >
          Agregar proveedor
        </button>
      </div>

      <AvisoError mensaje={error} />
      <div className="pie-formulario">
        <div className="acciones">
          <button type="submit" className="btn btn-amarillo" disabled={ocupado}>
            {textoGuardar}
          </button>
          {acciones}
        </div>
      </div>
    </form>
  );
}
