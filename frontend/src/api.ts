import { useCallback, useEffect, useState } from 'react';

// Error que devuelve la API, con el mensaje listo para mostrar.
export class ErrorApi extends Error {
  status: number;
  datos: Record<string, unknown>;

  constructor(status: number, mensaje: string, datos: Record<string, unknown> = {}) {
    super(mensaje);
    this.status = status;
    this.datos = datos;
  }
}

const SIN_CONEXION =
  'No se pudo conectar con el servidor. Revisá que la computadora que tiene la app esté prendida y probá de nuevo.';

export function mensajeDe(e: unknown): string {
  if (e instanceof ErrorApi) return e.message;
  return 'Algo salió mal. Probá de nuevo.';
}

let alPerderSesion: () => void = () => undefined;

// La sesión puede vencer o cerrarse desde otra computadora: quien la escucha manda a Iniciar Sesión.
export function siSeCierraLaSesion(f: () => void) {
  alPerderSesion = f;
}

interface Opciones {
  metodo?: 'GET' | 'POST' | 'PUT';
  datos?: unknown;
  formulario?: FormData;
  senal?: AbortSignal;
}

export async function pedir<T>(ruta: string, o: Opciones = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api' + ruta, {
      method: o.metodo ?? 'GET',
      headers: o.datos !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: o.formulario ?? (o.datos !== undefined ? JSON.stringify(o.datos) : undefined),
      credentials: 'same-origin',
      signal: o.senal,
    });
  } catch (e) {
    if (o.senal?.aborted) throw e;
    throw new ErrorApi(0, SIN_CONEXION);
  }
  let datos: (Record<string, unknown> & { error?: string }) | null = null;
  try {
    datos = await r.json();
  } catch {
    if (o.senal?.aborted) throw new ErrorApi(0, 'Cancelado');
    datos = null;
  }
  if (!r.ok) {
    if (r.status === 401 && ruta !== '/auth/login') alPerderSesion();
    const porDefecto = r.status >= 502 && r.status <= 504 ? SIN_CONEXION : 'Algo salió mal. Probá de nuevo.';
    throw new ErrorApi(r.status, typeof datos?.error === 'string' ? datos.error : porDefecto, datos ?? {});
  }
  return datos as T;
}

export const api = {
  get: <T>(ruta: string, senal?: AbortSignal) => pedir<T>(ruta, { senal }),
  post: <T>(ruta: string, datos: unknown = {}) => pedir<T>(ruta, { metodo: 'POST', datos }),
  put: <T>(ruta: string, datos: unknown) => pedir<T>(ruta, { metodo: 'PUT', datos }),
  subir: <T>(ruta: string, formulario: FormData) => pedir<T>(ruta, { metodo: 'POST', formulario }),
};

export interface Carga<T> {
  datos: T | undefined;
  error: string;
  cargando: boolean;
  recargar: () => void;
}

// Trae datos de la API cada vez que cambia la ruta; con ruta null no trae nada.
export function useDatos<T>(ruta: string | null): Carga<T> {
  const [estado, setEstado] = useState<{ datos: T | undefined; error: string; cargando: boolean }>({
    datos: undefined,
    error: '',
    cargando: ruta !== null,
  });
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    if (ruta === null) return;
    const control = new AbortController();
    setEstado((e) => ({ ...e, cargando: true, error: '' }));
    pedir<T>(ruta, { senal: control.signal }).then(
      (datos) => {
        if (!control.signal.aborted) setEstado({ datos, error: '', cargando: false });
      },
      (e: unknown) => {
        if (!control.signal.aborted) setEstado((s) => ({ ...s, error: mensajeDe(e), cargando: false }));
      },
    );
    return () => control.abort();
  }, [ruta, vuelta]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  return { ...estado, recargar };
}
