import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, siSeCierraLaSesion } from './api';
import { useAvisar } from './avisos';
import type { Usuario } from './tipos';

interface Sesion {
  usuario: Usuario | null;
  negocio: string;
  esAdmin: boolean;
  estado: 'cargando' | 'listo' | 'sin-conexion';
  // La sesión se cerró con "Cerrar Sesión": al volver a entrar no se vuelve a la pantalla anterior, porque puede
  // entrar otra persona. Si se cerró sola (venció), sí se vuelve.
  cerroSesion: boolean;
  entrar: (u: Usuario) => void;
  salir: () => Promise<void>;
  reintentar: () => void;
}

const Contexto = createContext<Sesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const avisar = useAvisar();
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [negocio, setNegocio] = useState('Cerrajería');
  const [estado, setEstado] = useState<Sesion['estado']>('cargando');
  const [cerroSesion, setCerroSesion] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const actual = useRef<Usuario | null>(null);
  actual.current = usuario;

  useEffect(() => {
    let vigente = true;
    api.get<{ usuario: Usuario | null; negocio: string }>('/auth/yo').then(
      (r) => {
        if (!vigente) return;
        setUsuario(r.usuario);
        setNegocio(r.negocio);
        setEstado('listo');
      },
      () => {
        if (vigente) setEstado('sin-conexion');
      },
    );
    return () => {
      vigente = false;
    };
  }, [vuelta]);

  useEffect(() => {
    document.title = negocio;
  }, [negocio]);

  useEffect(() => {
    siSeCierraLaSesion(() => {
      if (actual.current) avisar('Tu sesión se cerró. Volvé a iniciar sesión.', 'error');
      actual.current = null;
      setUsuario(null);
    });
  }, [avisar]);

  const salir = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Aunque el servidor no conteste, en esta computadora la sesión se cierra igual.
    }
    setCerroSesion(true);
    setUsuario(null);
  }, []);

  const entrar = useCallback((u: Usuario) => {
    setCerroSesion(false);
    setUsuario(u);
  }, []);

  const valor = useMemo<Sesion>(
    () => ({
      usuario,
      negocio,
      esAdmin: usuario?.rol === 'Administrador',
      estado,
      cerroSesion,
      entrar,
      salir,
      reintentar: () => {
        setEstado('cargando');
        setVuelta((v) => v + 1);
      },
    }),
    [usuario, negocio, estado, cerroSesion, entrar, salir],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion(): Sesion {
  const s = useContext(Contexto);
  if (!s) throw new Error('useSesion fuera de ProveedorSesion');
  return s;
}

// Para las pantallas que sólo se ven con sesión: ahí el usuario siempre está.
export function useUsuario(): Usuario {
  const { usuario } = useSesion();
  if (!usuario) throw new Error('Sin sesión');
  return usuario;
}
