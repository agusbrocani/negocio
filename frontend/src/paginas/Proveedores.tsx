import { useState } from 'react';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, Cargando, ErrorCarga, Modal } from '../componentes/comunes';
import { leerNumero, numeroATexto } from '../formato';
import { FORMAS_PEDIDO, type Proveedor } from '../tipos';

interface Formulario {
  id: number | null;
  activo: boolean;
  nombre: string;
  forma_pedido: string;
  telefono: string;
  mail: string;
  ganancia: string;
}

export function Proveedores() {
  const avisar = useAvisar();
  const datos = useDatos<Proveedor[]>('/proveedores');
  const [f, setF] = useState<Formulario | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const abrir = (p?: Proveedor) => {
    setError('');
    setF(
      p
        ? { id: p.id, activo: p.activo, nombre: p.nombre, forma_pedido: p.forma_pedido, telefono: p.telefono, mail: p.mail, ganancia: numeroATexto(p.ganancia) }
        : { id: null, activo: true, nombre: '', forma_pedido: 'WhatsApp', telefono: '', mail: '', ganancia: '' },
    );
  };

  async function enviar(promesa: () => Promise<{ mensaje: string }>) {
    setOcupado(true);
    try {
      const r = await promesa();
      avisar(r.mensaje);
      setF(null);
      datos.recargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  function guardar(f: Formulario) {
    if (!f.nombre.trim()) {
      setError('Ingresá el nombre.');
      return;
    }
    const ganancia = f.ganancia.trim() ? leerNumero(f.ganancia) : null;
    if (f.ganancia.trim() && (ganancia === null || ganancia < 0)) {
      setError('La ganancia no es válida.');
      return;
    }
    const cuerpo = { nombre: f.nombre, forma_pedido: f.forma_pedido, telefono: f.telefono, mail: f.mail, ganancia };
    enviar(() => (f.id ? api.put(`/proveedores/${f.id}`, cuerpo) : api.post('/proveedores', cuerpo)));
  }

  const poner = (cambios: Partial<Formulario>) => {
    setF((x) => (x ? { ...x, ...cambios } : x));
    setError('');
  };

  return (
    <>
      <div className="encabezado">
        <h1>Proveedores</h1>
        <button type="button" className="btn btn-amarillo" onClick={() => abrir()}>
          Nuevo proveedor
        </button>
      </div>
      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!datos.datos && !datos.error && <Cargando />}
      {datos.datos && datos.datos.length === 0 && <p className="vacio">Todavía no hay proveedores.</p>}
      {datos.datos && datos.datos.length > 0 && (
        <div className="tabla-caja">
          <table className="tabla tabla-media">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th>Cómo se le pide</th>
                <th>Teléfono</th>
                <th className="num">Ganancia</th>
                <th className="num">Órdenes pendientes</th>
                <th className="accion">
                  <span className="oculto-visual">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {datos.datos.map((p) => (
                <tr key={p.id} className={p.activo ? undefined : 'de-baja'}>
                  <td>
                    {p.nombre} {!p.activo && <span className="etiqueta">De baja</span>}
                  </td>
                  <td>{p.forma_pedido}</td>
                  <td>{p.telefono || '—'}</td>
                  <td className="num">{p.ganancia === null ? '—' : `${numeroATexto(p.ganancia)} %`}</td>
                  <td className="num">{p.ordenes_pendientes || '—'}</td>
                  <td className="accion">
                    <button type="button" className="btn btn-chico btn-suave" onClick={() => abrir(p)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {f && (
        <Modal titulo={f.id ? f.nombre || 'Proveedor' : 'Nuevo proveedor'} alCerrar={() => setF(null)}>
          <AvisoError mensaje={error} />
          <label className="campo">
            <span className="rotulo">Nombre</span>
            <input className="control" value={f.nombre} onChange={(e) => poner({ nombre: e.target.value })} maxLength={120} />
          </label>
          <label className="campo">
            <span className="rotulo">Cómo se le pide</span>
            <select className="control" value={f.forma_pedido} onChange={(e) => poner({ forma_pedido: e.target.value })}>
              {FORMAS_PEDIDO.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <div className="campos">
            <label className="campo">
              <span className="rotulo">Teléfono</span>
              <input className="control" type="tel" value={f.telefono} onChange={(e) => poner({ telefono: e.target.value })} maxLength={60} />
            </label>
            <label className="campo">
              <span className="rotulo">Mail</span>
              <input className="control" type="email" value={f.mail} onChange={(e) => poner({ mail: e.target.value })} maxLength={120} />
            </label>
          </div>
          <label className="campo">
            <span className="rotulo">Ganancia (%)</span>
            <input className="control control-numero" inputMode="decimal" value={f.ganancia} onChange={(e) => poner({ ganancia: e.target.value })} />
            <span className="ayuda">Se usa al importar su lista, para los artículos que no tienen ganancia propia.</span>
          </label>
          <div className="modal-acciones">
            <button type="button" className="btn btn-amarillo" onClick={() => guardar(f)} disabled={ocupado}>
              Guardar
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setF(null)}>
              Cancelar
            </button>
          </div>
          {f.id && (
            <button
              type="button"
              className={f.activo ? 'btn-link peligro' : 'btn-link'}
              style={{ alignSelf: 'flex-start' }}
              disabled={ocupado}
              onClick={() => enviar(() => api.post(`/proveedores/${f.id}/${f.activo ? 'baja' : 'reactivar'}`))}
            >
              {f.activo ? 'Dar de baja este proveedor' : 'Reactivar este proveedor'}
            </button>
          )}
        </Modal>
      )}
    </>
  );
}
