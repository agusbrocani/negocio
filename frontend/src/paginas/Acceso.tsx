import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api, mensajeDe } from '../api';
import { AvisoError, CampoClave, Cargando, Logo } from '../componentes/comunes';
import { useSesion } from '../sesion';
import type { Usuario } from '../tipos';

// Iniciar Sesión, Registrarse, Recuperar Contraseña y Crear contraseña nueva comparten este marco.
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

export function Entrar() {
  const { entrar } = useSesion();
  const navegar = useNavigate();
  const lugar = useLocation();
  const [mail, setMail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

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
      setOcupado(false);
    }
  }

  return (
    <MarcoAcceso titulo="Iniciar Sesión">
      <form onSubmit={enviar} noValidate>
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
            autoComplete="username"
            autoFocus
          />
        </label>
        <CampoClave
          etiqueta="Contraseña"
          valor={clave}
          alCambiar={(v) => {
            setClave(v);
            setError('');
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
  const [listo, setListo] = useState('');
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
      setListo(r.mensaje);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  if (listo) {
    return (
      <MarcoAcceso titulo="Registrarse">
        <p className="aviso aviso-ok" role="status">
          {listo}
        </p>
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
        <p className="nota">Después, un administrador te asigna un rol y ya podés entrar.</p>
        <button type="submit" className="btn btn-amarillo btn-grande" disabled={ocupado}>
          Registrarse
        </button>
      </form>
      <Volver />
    </MarcoAcceso>
  );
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
