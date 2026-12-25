import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api, mensajeDe, type ErrorApi } from '../api';
import { AvisoError, CampoClave, Cargando, Logo } from '../componentes/comunes';
import { useSesion } from '../sesion';
import type { Usuario } from '../tipos';

// Iniciar Sesión, Registrarse, Confirmar mail, Recuperar Contraseña y Crear contraseña nueva comparten este marco.
function MarcoAcceso({ titulo, children }: { titulo: string; children: ReactNode }) {
  const { negocio } = useSesion();
  return (
    <div className="acceso">
      <div className="acceso-marca">
        <Logo ancho={200} />
        <p className="nombre">{negocio}</p>
        <p className="lema">Ventas, stock y trabajos en un solo lugar.</p>
      </div>
      <main className="acceso-caja">
        <h1>{titulo}</h1>
        {children}
      </main>
    </div>
  );
}

const Volver = () => (
  <Link to="/entrar" className="btn-link" style={{ alignSelf: 'flex-start' }}>
    Volver a Iniciar Sesión
  </Link>
);

// Un dato que manda la API junto con el error, como mailSinConfirmar o enlaceVencido.
const datoDelError = (e: unknown, dato: string) => !!(e as Partial<ErrorApi>).datos?.[dato];

// Pide otro enlace para confirmar el mail de una cuenta.
function ReenviarConfirmacion({ mail }: { mail: string }) {
  const [listo, setListo] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function reenviar() {
    setOcupado(true);
    setError('');
    try {
      const r = await api.post<{ mensaje: string }>('/auth/reenviar-confirmacion', { mail });
      setListo(r.mensaje);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  if (listo) {
    return (
      <p className="aviso aviso-ok" role="status">
        {listo}
      </p>
    );
  }
  return (
    <>
      <AvisoError mensaje={error} />
      <button type="button" className="btn btn-suave" style={{ alignSelf: 'flex-start' }} disabled={ocupado} onClick={reenviar}>
        Mandar el enlace de nuevo
      </button>
    </>
  );
}

export function Entrar() {
  const { entrar } = useSesion();
  const navegar = useNavigate();
  const lugar = useLocation();
  const [mail, setMail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [sinConfirmar, setSinConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const corregir = () => {
    setError('');
    setSinConfirmar(false);
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!mail.trim() || !clave) {
      setError('Ingresá el mail y la contraseña.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.post<{ usuario: Usuario }>('/auth/login', { mail, clave });
      entrar(r.usuario);
      const desde = (lugar.state as { desde?: string } | null)?.desde;
      navegar(desde && desde !== '/entrar' ? desde : '/venta', { replace: true });
    } catch (err) {
      setError(mensajeDe(err));
      setSinConfirmar(datoDelError(err, 'mailSinConfirmar'));
      setOcupado(false);
    }
  }

  return (
    <MarcoAcceso titulo="Iniciar Sesión">
      <form onSubmit={enviar} noValidate>
        <AvisoError mensaje={error} />
        {sinConfirmar && <ReenviarConfirmacion mail={mail} />}
        <label className="campo">
          <span className="rotulo">Mail</span>
          <input
            className="control"
            type="email"
            value={mail}
            onChange={(e) => {
              setMail(e.target.value);
              corregir();
            }}
            autoComplete="username"
            autoFocus
          />
        </label>
        <CampoClave
          etiqueta="Contraseña"
          valor={clave}
          alCambiar={(v) => {
            setClave(v);
            corregir();
          }}
          autoComplete="current-password"
        />
        <Link to="/recuperar" className="btn-link" style={{ alignSelf: 'flex-start' }}>
          Recuperar Contraseña
        </Link>
        <button type="submit" className="btn btn-amarillo btn-grande" disabled={ocupado}>
          Iniciar Sesión
        </button>
      </form>
      <div className="acceso-pie">
        <p>¿No tenés cuenta? Creala y un administrador te habilita.</p>
        <Link to="/registrarse" className="btn-link" style={{ alignSelf: 'flex-start' }}>
          Registrarse
        </Link>
      </div>
    </MarcoAcceso>
  );
}

export function Registrarse() {
  const [d, setD] = useState({ nombre: '', mail: '', clave: '', clave2: '' });
  const [error, setError] = useState('');
  // La cuenta ya está creada: lo que contestó el servidor y si el mail salió.
  const [creada, setCreada] = useState<{ mensaje: string; mailEnviado: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cambiar = (campo: keyof typeof d) => (v: string) => {
    setD({ ...d, [campo]: v });
    setError('');
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!d.nombre.trim() || !d.mail.trim() || !d.clave || !d.clave2) {
      setError('Completá todos los datos.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>('/auth/registro', d);
      setCreada({ mensaje: r.mensaje, mailEnviado: true });
    } catch (err) {
      // Si la cuenta se creó pero el mail no salió, se puede pedir otro enlace.
      if (datoDelError(err, 'cuentaCreada')) setCreada({ mensaje: mensajeDe(err), mailEnviado: false });
      else setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  if (creada) {
    return (
      <MarcoAcceso titulo="Registrarse">
        {creada.mailEnviado ? (
          <>
            <p className="aviso aviso-ok" role="status">
              {creada.mensaje}
            </p>
            <p>Abrí el enlace del mail para terminar. Si no lo encontrás, fijate en el correo no deseado.</p>
          </>
        ) : (
          <AvisoError mensaje={creada.mensaje} />
        )}
        <ReenviarConfirmacion mail={d.mail} />
        <Link to="/entrar" className="btn btn-amarillo btn-grande">
          Ir a Iniciar Sesión
        </Link>
      </MarcoAcceso>
    );
  }

  return (
    <MarcoAcceso titulo="Registrarse">
      <form onSubmit={enviar} noValidate>
        <AvisoError mensaje={error} />
        <label className="campo">
          <span className="rotulo">Nombre y apellido</span>
          <input className="control" value={d.nombre} onChange={(e) => cambiar('nombre')(e.target.value)} autoComplete="name" autoFocus />
        </label>
        <label className="campo">
          <span className="rotulo">Mail</span>
          <input className="control" type="email" value={d.mail} onChange={(e) => cambiar('mail')(e.target.value)} autoComplete="email" />
        </label>
        <CampoClave etiqueta="Contraseña" valor={d.clave} alCambiar={cambiar('clave')} autoComplete="new-password" />
        <CampoClave etiqueta="Repetir contraseña" valor={d.clave2} alCambiar={cambiar('clave2')} autoComplete="new-password" />
        <p className="nota">Te mandamos un mail para confirmar que es tuyo. Después, un administrador te asigna un rol y ya podés entrar.</p>
        <button type="submit" className="btn btn-amarillo btn-grande" disabled={ocupado}>
          Registrarse
        </button>
      </form>
      <Volver />
    </MarcoAcceso>
  );
}

export function ConfirmarMail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [estado, setEstado] = useState<{ listo?: string; error?: string; vencido?: boolean }>(token ? {} : { vencido: true });
  const pedido = useRef(false);

  const confirmar = useCallback(async () => {
    setEstado({});
    try {
      const r = await api.post<{ mensaje: string }>('/auth/confirmar-mail', { token });
      setEstado({ listo: r.mensaje });
    } catch (e) {
      setEstado(datoDelError(e, 'enlaceVencido') ? { vencido: true } : { error: mensajeDe(e) });
    }
  }, [token]);

  useEffect(() => {
    // Una sola vez, aunque React monte la pantalla dos veces mientras se programa (modo estricto).
    if (!token || pedido.current) return;
    pedido.current = true;
    void confirmar();
  }, [token, confirmar]);

  let contenido: ReactNode = <Cargando />;
  if (estado.listo) {
    contenido = (
      <>
        <p className="aviso aviso-ok" role="status">
          {estado.listo}
        </p>
        <Link to="/entrar" className="btn btn-amarillo btn-grande">
          Ir a Iniciar Sesión
        </Link>
      </>
    );
  } else if (estado.vencido) {
    contenido = (
      <>
        <p className="aviso aviso-error" role="alert">
          El enlace ya no sirve.
        </p>
        <p>Para que te mandemos otro, iniciá sesión con tu mail y tu contraseña.</p>
        <Link to="/entrar" className="btn btn-amarillo btn-grande">
          Ir a Iniciar Sesión
        </Link>
      </>
    );
  } else if (estado.error) {
    contenido = (
      <>
        <AvisoError mensaje={estado.error} />
        <button type="button" className="btn btn-amarillo btn-grande" onClick={confirmar}>
          Probar de nuevo
        </button>
        <Volver />
      </>
    );
  }

  return <MarcoAcceso titulo="Confirmar mail">{contenido}</MarcoAcceso>;
}

export function Recuperar() {
  const [mail, setMail] = useState('');
  const [error, setError] = useState('');
  const [listo, setListo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!mail.trim()) {
      setError('Ingresá el mail.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>('/auth/recuperar', { mail });
      setListo(r.mensaje);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <MarcoAcceso titulo="Recuperar Contraseña">
      {listo ? (
        <p className="aviso aviso-ok" role="status">
          {listo}
        </p>
      ) : (
        <form onSubmit={enviar} noValidate>
          <p>Te mandamos un mail con un enlace para crear una contraseña nueva.</p>
          <AvisoError mensaje={error} />
          <label className="campo">
            <span className="rotulo">Mail</span>
            <input
              className="control"
              type="email"
              value={mail}
              onChange={(e) => {
                setMail(e.target.value);
                setError('');
              }}
              autoComplete="email"
              autoFocus
            />
          </label>
          <button type="submit" className="btn btn-amarillo btn-grande" disabled={ocupado}>
            Enviar enlace
          </button>
        </form>
      )}
      <Volver />
    </MarcoAcceso>
  );
}

export function NuevaContrasena() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [valido, setValido] = useState<boolean | null>(token ? null : false);
  const [clave, setClave] = useState('');
  const [clave2, setClave2] = useState('');
  const [error, setError] = useState('');
  const [listo, setListo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.get<{ valido: boolean }>(`/auth/recuperar/${encodeURIComponent(token)}`).then(
      (r) => setValido(r.valido),
      (e: unknown) => {
        setValido(true);
        setError(mensajeDe(e));
      },
    );
  }, [token]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!clave || !clave2) {
      setError('Completá las dos contraseñas.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>('/auth/nueva-clave', { token, clave, clave2 });
      setListo(r.mensaje);
    } catch (err) {
      setError(mensajeDe(err));
      if ((err as { datos?: { enlaceVencido?: boolean } }).datos?.enlaceVencido) setValido(false);
    } finally {
      setOcupado(false);
    }
  }

  let contenido: ReactNode;
  if (valido === null) contenido = <Cargando />;
  else if (listo) {
    contenido = (
      <>
        <p className="aviso aviso-ok" role="status">
          {listo}
        </p>
        <Link to="/entrar" className="btn btn-amarillo btn-grande">
          Ir a Iniciar Sesión
        </Link>
      </>
    );
  } else if (!valido) {
    contenido = (
      <>
        <p className="aviso aviso-error" role="alert">
          El enlace ya no sirve. Pedí uno nuevo.
        </p>
        <Link to="/recuperar" className="btn btn-amarillo btn-grande">
          Pedir un enlace nuevo
        </Link>
        <Volver />
      </>
    );
  } else {
    contenido = (
      <>
        <form onSubmit={enviar} noValidate>
          <p>Llegaste desde el enlace del mail. El enlace sirve una sola vez.</p>
          <AvisoError mensaje={error} />
          <CampoClave
            etiqueta="Contraseña nueva"
            valor={clave}
            alCambiar={(v) => {
              setClave(v);
              setError('');
            }}
            autoComplete="new-password"
            autoFocus
          />
          <CampoClave
            etiqueta="Repetir contraseña nueva"
            valor={clave2}
            alCambiar={(v) => {
              setClave2(v);
              setError('');
            }}
            autoComplete="new-password"
          />
          <button type="submit" className="btn btn-amarillo btn-grande" disabled={ocupado}>
            Guardar contraseña
          </button>
        </form>
        <Volver />
      </>
    );
  }

  return <MarcoAcceso titulo="Crear contraseña nueva">{contenido}</MarcoAcceso>;
}
