import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { BuscadorArticulos } from '../componentes/BuscadorArticulos';
import { AvisoError, Cargando, Confirmar, ErrorCarga } from '../componentes/comunes';
import { cuando, leerEntero, leerNumero, numeroATexto, plata } from '../formato';
import { ESTADOS_TRABAJO, MEDIOS, type EstadoTrabajo, type Medio, type TipoTrabajo, type TrabajoDetalle } from '../tipos';

interface Producto {
  articulo_id: number;
  nombre: string;
  cantidad: string;
}

interface Formulario {
  descripcion: string;
  tipo: TipoTrabajo;
  estado: EstadoTrabajo;
  responsable_id: string;
  cliente: string;
  telefono: string;
  direccion: string;
  dia: string;
  hora: string;
  presupuesto: string;
  productos: Producto[];
  sena: string;
  senaMedio: Medio;
}

const VACIO: Formulario = {
  descripcion: '',
  tipo: 'A domicilio',
  estado: 'Pendiente',
  responsable_id: '',
  cliente: '',
  telefono: '',
  direccion: '',
  dia: '',
  hora: '',
  presupuesto: '',
  productos: [],
  sena: '',
  senaMedio: 'Efectivo',
};

function desdeTrabajo(t: TrabajoDetalle): Formulario {
  return {
    ...VACIO,
    descripcion: t.descripcion,
    tipo: t.tipo,
    estado: t.estado === 'Cancelado' ? 'Pendiente' : t.estado,
    responsable_id: t.responsable_id ? String(t.responsable_id) : '',
    cliente: t.cliente,
    telefono: t.telefono,
    direccion: t.direccion,
    dia: t.dia ?? '',
    hora: t.hora ?? '',
    presupuesto: numeroATexto(t.presupuesto),
    productos: t.productos.map((p) => ({ articulo_id: p.articulo_id, nombre: p.nombre, cantidad: String(p.cantidad) })),
  };
}

export function Trabajo() {
  const { id } = useParams();
  const nuevo = !id;
  const navegar = useNavigate();
  const avisar = useAvisar();
  const trabajo = useDatos<TrabajoDetalle>(nuevo ? null : `/trabajos/${id}`);
  const usuarios = useDatos<{ id: number; nombre: string }[]>('/usuarios/activos');
  const [f, setF] = useState<Formulario>(VACIO);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  useEffect(() => {
    if (trabajo.datos) setF(desdeTrabajo(trabajo.datos));
  }, [trabajo.datos]);

  const poner = <K extends keyof Formulario>(campo: K, valor: Formulario[K]) => {
    setF((x) => ({ ...x, [campo]: valor }));
    setError('');
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!f.descripcion.trim()) {
      setError('Ingresá qué hay que hacer.');
      return;
    }
    const presupuesto = f.presupuesto.trim() ? leerNumero(f.presupuesto) : null;
    if (f.presupuesto.trim() && (presupuesto === null || presupuesto <= 0)) {
      setError('El presupuesto no es válido.');
      return;
    }
    const sena = f.sena.trim() ? leerNumero(f.sena) : null;
    if (f.sena.trim() && (sena === null || sena <= 0)) {
      setError('La seña no es válida.');
      return;
    }
    const productos = [];
    for (const p of f.productos) {
      const n = leerEntero(p.cantidad);
      if (n === null || n <= 0) {
        setError(`La cantidad de ${p.nombre} no es válida.`);
        return;
      }
      productos.push({ articulo_id: p.articulo_id, cantidad: n });
    }
    const cuerpo = {
      descripcion: f.descripcion,
      tipo: f.tipo,
      estado: f.estado,
      responsable_id: f.responsable_id ? Number(f.responsable_id) : null,
      cliente: f.cliente,
      telefono: f.telefono,
      direccion: f.tipo === 'A domicilio' ? f.direccion : '',
      dia: f.dia || null,
      hora: f.hora || null,
      presupuesto,
      productos,
      ...(nuevo && sena ? { sena: [{ medio: f.senaMedio, monto: sena }] } : {}),
    };
    setOcupado(true);
    try {
      const r = nuevo
        ? await api.post<{ mensaje: string }>('/trabajos', cuerpo)
        : await api.put<{ mensaje: string }>(`/trabajos/${id}`, cuerpo);
      avisar(r.mensaje);
      navegar('/trabajos');
    } catch (err) {
      setError(mensajeDe(err));
      setOcupado(false);
    }
  }

  async function cancelarTrabajo() {
    try {
      const r = await api.post<{ mensaje: string }>(`/trabajos/${id}/cancelar`);
      avisar(r.mensaje);
      navegar('/trabajos');
    } catch (err) {
      setCancelando(false);
      avisar(mensajeDe(err), 'error');
    }
  }

  if (!nuevo && trabajo.error) return <ErrorCarga mensaje={trabajo.error} reintentar={trabajo.recargar} />;
  if (!nuevo && !trabajo.datos) return <Cargando />;
  const t = trabajo.datos;
  const cancelado = !!t?.cancelado;

  return (
    <>
      <div className="encabezado">
        <h1>{nuevo ? 'Nuevo trabajo' : t?.descripcion}</h1>
        {cancelado && <span className="etiqueta etiqueta-error">CANCELADO</span>}
      </div>
      {cancelado && <p className="aviso aviso-alerta">Este trabajo está cancelado: ya no se puede modificar.</p>}

      <form className="tarjeta" onSubmit={guardar} noValidate>
        <fieldset disabled={cancelado} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="campos">
            <label className="campo">
              <span className="rotulo">Tipo</span>
              <select className="control" value={f.tipo} onChange={(e) => poner('tipo', e.target.value as TipoTrabajo)}>
                <option>A domicilio</option>
                <option>En el local</option>
              </select>
            </label>
            <label className="campo">
              <span className="rotulo">Estado</span>
              <select className="control" value={f.estado} onChange={(e) => poner('estado', e.target.value as EstadoTrabajo)}>
                {ESTADOS_TRABAJO.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span className="rotulo">Quién lo hace</span>
              <select className="control" value={f.responsable_id} onChange={(e) => poner('responsable_id', e.target.value)}>
                <option value="">Sin asignar</option>
                {(usuarios.datos ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
                {t?.responsable_id && !usuarios.datos?.some((u) => u.id === t.responsable_id) && (
                  <option value={t.responsable_id}>{t.responsable}</option>
                )}
              </select>
            </label>
          </div>
          <div className="campos">
            <label className="campo campo-ancho">
              <span className="rotulo">Qué hay que hacer</span>
              <input className="control" value={f.descripcion} onChange={(e) => poner('descripcion', e.target.value)} maxLength={300} autoFocus={nuevo} />
            </label>
            <label className="campo">
              <span className="rotulo">Cliente</span>
              <input className="control" value={f.cliente} onChange={(e) => poner('cliente', e.target.value)} maxLength={300} />
            </label>
            <label className="campo">
              <span className="rotulo">Teléfono</span>
              <input className="control" type="tel" value={f.telefono} onChange={(e) => poner('telefono', e.target.value)} maxLength={300} />
            </label>
          </div>
          <div className="campos">
            {f.tipo === 'A domicilio' && (
              <label className="campo campo-ancho">
                <span className="rotulo">Dirección</span>
                <input className="control" value={f.direccion} onChange={(e) => poner('direccion', e.target.value)} maxLength={300} />
              </label>
            )}
            <label className="campo campo-chico">
              <span className="rotulo">Día</span>
              <input className="control" type="date" value={f.dia} onChange={(e) => poner('dia', e.target.value)} />
            </label>
            <label className="campo campo-chico">
              <span className="rotulo">Hora</span>
              <input className="control" type="time" value={f.hora} onChange={(e) => poner('hora', e.target.value)} />
            </label>
            <label className="campo campo-chico">
              <span className="rotulo">Presupuesto</span>
              <input className="control control-numero" inputMode="decimal" value={f.presupuesto} onChange={(e) => poner('presupuesto', e.target.value)} />
            </label>
          </div>

          <div className="columna">
            <h2>Productos que se usan</h2>
            <p className="nota">Se descuentan del stock cuando se entrega el trabajo.</p>
            {f.productos.map((p, i) => (
              <div key={p.articulo_id} className="acciones">
                <input
                  className="control control-chico control-numero"
                  style={{ width: 72 }}
                  inputMode="numeric"
                  value={p.cantidad}
                  aria-label={`Cantidad de ${p.nombre}`}
                  onChange={(e) => poner('productos', f.productos.map((x, j) => (j === i ? { ...x, cantidad: e.target.value } : x)))}
                />
                <span>{p.nombre}</span>
                <button type="button" className="btn-link" onClick={() => poner('productos', f.productos.filter((_, j) => j !== i))}>
                  Quitar
                </button>
              </div>
            ))}
            {agregando ? (
              <BuscadorArticulos
                etiqueta="Buscar producto"
                autoFocus
                filtrar={(a) => a.tipo === 'Producto'}
                detalle={(a) => (a.stock === null ? '' : `Stock ${a.stock}`)}
                alElegir={(a) => {
                  const ya = f.productos.find((p) => p.articulo_id === a.id);
                  poner(
                    'productos',
                    ya
                      ? f.productos.map((p) => (p === ya ? { ...p, cantidad: String((leerEntero(p.cantidad) ?? 0) + 1) } : p))
                      : [...f.productos, { articulo_id: a.id, nombre: a.nombre, cantidad: '1' }],
                  );
                  setAgregando(false);
                }}
              />
            ) : (
              <button type="button" className="btn btn-suave" style={{ alignSelf: 'flex-start' }} onClick={() => setAgregando(true)}>
                Agregar producto
              </button>
            )}
          </div>

          {nuevo && (
            <div className="campos">
              <label className="campo campo-chico">
                <span className="rotulo">Seña (si deja)</span>
                <input className="control control-numero" inputMode="decimal" value={f.sena} onChange={(e) => poner('sena', e.target.value)} />
              </label>
              <label className="campo campo-chico">
                <span className="rotulo">Medio de la seña</span>
                <select className="control" value={f.senaMedio} onChange={(e) => poner('senaMedio', e.target.value as Medio)}>
                  {MEDIOS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </fieldset>

        {t && (
          <div className="columna">
            <h2>Pagos</h2>
            {t.pagos.length === 0 && <p className="nota">Todavía no pagó nada.</p>}
            {t.pagos.map((p, i) => (
              <p key={p.id}>
                {p.monto < 0 ? 'Devolución' : i === 0 && t.presupuesto !== null && p.monto < t.presupuesto ? 'Seña' : 'Pago'}:{' '}
                <strong>{plata(p.monto)}</strong> en {p.medio} · {cuando(p.fecha)} · {p.cobro}
              </p>
            ))}
            {t.saldo !== null && !cancelado && (
              <div className="acciones">
                <strong>Saldo: {plata(t.saldo)}</strong>
                {t.saldo > 0 && (
                  <Link to={`/pagos?trabajo=${t.id}`} className="btn btn-chico btn-borde">
                    Registrar Pago
                  </Link>
                )}
              </div>
            )}
          </div>
        )}

        <AvisoError mensaje={error} />
        <div className="pie-formulario">
          <div className="acciones">
            {!cancelado && (
              <button type="submit" className="btn btn-amarillo" disabled={ocupado}>
                Guardar
              </button>
            )}
            <Link to="/trabajos" className="btn btn-borde">
              {cancelado ? 'Volver' : 'Cancelar'}
            </Link>
          </div>
          {!nuevo && !cancelado && (
            <button type="button" className="btn btn-peligro" onClick={() => setCancelando(true)}>
              Cancelar trabajo
            </button>
          )}
        </div>
      </form>

      {cancelando && t && (
        <Confirmar
          titulo="¿Cancelar el trabajo?"
          textoSi="Cancelar trabajo"
          textoNo="No cancelar"
          peligro
          alConfirmar={cancelarTrabajo}
          alCerrar={() => setCancelando(false)}
        >
          <p>
            {t.descripcion}
            {t.cliente ? ` · ${t.cliente}` : ''}
          </p>
          {t.pagado > 0 && <p className="aviso aviso-alerta">Pagó {plata(t.pagado)}: hay que devolvérselo y queda registrado.</p>}
          {t.estado === 'Entregado' && <p>Los productos que se usaron vuelven al stock.</p>}
        </Confirmar>
      )}
    </>
  );
}
