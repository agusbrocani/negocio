import { useState } from 'react';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, Cargando, Confirmar, ErrorCarga, Modal } from '../componentes/comunes';
import { diaRelativo, isoLocal } from '../formato';
import { useUsuario } from '../sesion';
import type { Rol } from '../tipos';

interface Cuenta {
  id: number;
  nombre: string;
  mail: string;
  rol: Rol | null;
  activo: boolean;
  mail_confirmado: boolean;
  creado_en: string;
}

function estadoDe(u: Cuenta) {
  if (!u.activo) return 'De baja';
  return u.mail_confirmado ? 'Activa' : 'Falta confirmar el mail';
}

// Gestionar Usuarios y Asignar Rol. Siempre tiene que quedar al menos un administrador.
export function Usuarios() {
  const avisar = useAvisar();
  const yo = useUsuario();
  const datos = useDatos<Cuenta[]>('/usuarios');
  const [rolElegido, setRolElegido] = useState<Record<number, Rol>>({});
  const [editando, setEditando] = useState<Cuenta | null>(null);
  const [nombre, setNombre] = useState('');
  const [mail, setMail] = useState('');
  const [error, setError] = useState('');
  const [baja, setBaja] = useState<Cuenta | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function accion(ruta: string, cuerpo: unknown = {}) {
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>(ruta, cuerpo);
      avisar(r.mensaje);
    } catch (e) {
      avisar(mensajeDe(e), 'error');
    } finally {
      setOcupado(false);
      datos.recargar();
    }
  }

  async function guardarCuenta(cuenta: Cuenta) {
    setOcupado(true);
    try {
      const r = await api.put<{ mensaje: string }>(`/usuarios/${cuenta.id}`, { nombre, mail });
      avisar(r.mensaje);
      setEditando(null);
      datos.recargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  if (datos.error) return <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />;
  if (!datos.datos) return <Cargando />;

  // Una cuenta espera un rol cuando ya confirmó su mail. Las demás van en la tabla.
  const esperan = datos.datos.filter((u) => u.activo && !u.rol && u.mail_confirmado);
  const conRol = datos.datos.filter((u) => !esperan.includes(u));
  const admins = datos.datos.filter((u) => u.activo && u.rol === 'Administrador').length;

  return (
    <>
      <h1>Usuarios</h1>
      {esperan.map((u) => (
        <div key={u.id} className="aviso aviso-alerta aviso-con-accion">
          <span>
            <strong>{u.nombre}</strong> espera un rol
            <br />
            <span style={{ fontWeight: 400 }}>
              {u.mail} · se registró {diaRelativo(isoLocal(new Date(u.creado_en))).toLowerCase()}
            </span>
          </span>
          <span className="acciones">
            <select
              className="control control-chico"
              style={{ width: 170 }}
              aria-label={`Rol para ${u.nombre}`}
              value={rolElegido[u.id] ?? 'Vendedor'}
              onChange={(e) => setRolElegido({ ...rolElegido, [u.id]: e.target.value as Rol })}
            >
              <option>Vendedor</option>
              <option>Administrador</option>
            </select>
            <button type="button" className="btn btn-chico" disabled={ocupado} onClick={() => accion(`/usuarios/${u.id}/rol`, { rol: rolElegido[u.id] ?? 'Vendedor' })}>
              Asignar Rol
            </button>
          </span>
        </div>
      ))}

      <div className="tabla-caja">
        <table className="tabla tabla-media">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Mail</th>
              <th>Rol</th>
              <th>Estado</th>
              <th className="accion">
                <span className="oculto-visual">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {conRol.map((u) => {
              const unicoAdmin = u.activo && u.rol === 'Administrador' && admins <= 1;
              return (
                <tr key={u.id} className={u.activo ? undefined : 'de-baja'}>
                  <td>
                    {u.nombre}
                    {u.id === yo.id && <span className="nota"> (vos)</span>}
                  </td>
                  <td>{u.mail}</td>
                  <td>
                    {u.activo && u.rol ? (
                      <select
                        className="control control-chico"
                        style={{ width: 170 }}
                        aria-label={`Rol de ${u.nombre}`}
                        value={u.rol}
                        disabled={ocupado || unicoAdmin}
                        onChange={(e) => accion(`/usuarios/${u.id}/rol`, { rol: e.target.value })}
                      >
                        <option>Administrador</option>
                        <option>Vendedor</option>
                      </select>
                    ) : (
                      (u.rol ?? 'Sin rol')
                    )}
                  </td>
                  <td>{estadoDe(u)}</td>
                  <td className="accion">
                    <span className="acciones" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-chico btn-suave"
                        disabled={ocupado}
                        onClick={() => {
                          setEditando(u);
                          setNombre(u.nombre);
                          setMail(u.mail);
                          setError('');
                        }}
                      >
                        Editar
                      </button>
                      {!u.activo ? (
                        <button type="button" className="btn btn-chico btn-borde" disabled={ocupado} onClick={() => accion(`/usuarios/${u.id}/reactivar`)}>
                          Reactivar
                        </button>
                      ) : unicoAdmin ? (
                        <span className="nota">Único administrador</span>
                      ) : u.id !== yo.id ? (
                        <button type="button" className="btn btn-chico btn-suave" disabled={ocupado} onClick={() => setBaja(u)}>
                          Dar de baja
                        </button>
                      ) : null}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editando && (
        <Modal titulo={`Cuenta de ${editando.nombre}`} alCerrar={() => setEditando(null)}>
          <AvisoError mensaje={error} />
          <label className="campo">
            <span className="rotulo">Nombre y apellido</span>
            <input className="control" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label className="campo">
            <span className="rotulo">Mail</span>
            <input className="control" type="email" value={mail} onChange={(e) => setMail(e.target.value)} />
          </label>
          <div className="modal-acciones">
            <button type="button" className="btn btn-amarillo" onClick={() => guardarCuenta(editando)} disabled={ocupado}>
              Guardar
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setEditando(null)}>
              Cancelar
            </button>
          </div>
        </Modal>
      )}

      {baja && (
        <Confirmar
          titulo={`¿Dar de baja a ${baja.nombre}?`}
          textoSi="Dar de baja"
          textoNo="Volver"
          peligro
          alConfirmar={async () => {
            await accion(`/usuarios/${baja.id}/baja`);
            setBaja(null);
          }}
          alCerrar={() => setBaja(null)}
        >
          <p>No va a poder entrar más. Lo que hizo queda registrado. Se puede reactivar.</p>
        </Confirmar>
      )}
    </>
  );
}
