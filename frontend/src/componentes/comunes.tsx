import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ErrorApi, mensajeDe } from '../api';

// La llave del logo de la interfaz tentativa.
export function Logo({ ancho = 120 }: { ancho?: number }) {
  return (
    <svg width={ancho} height={(ancho * 170) / 480} viewBox="0 0 480 170" aria-hidden="true" focusable="false">
      <g fill="#F5B921">
        <path fillRule="evenodd" d="M78 14a71 71 0 1 0 0 142a71 71 0 1 0 0-142zM60 53a32 32 0 1 1 0 64a32 32 0 1 1 0-64z" />
        <path d="M144 64h20v42h-20z" />
        <path d="M160 74h304a11 11 0 0 1 0 22H160z" />
        <path d="M322 78V28h22v16h18V22h24v30h18V34h22v44z" />
      </g>
    </svg>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return <p className="estado-carga">{texto}</p>;
}

export function ErrorCarga({ mensaje, reintentar }: { mensaje: string; reintentar?: () => void }) {
  return (
    <div className="aviso aviso-error aviso-con-accion" role="alert">
      <span>{mensaje}</span>
      {reintentar && (
        <button type="button" className="btn btn-chico btn-borde" onClick={reintentar}>
          Probar de nuevo
        </button>
      )}
    </div>
  );
}

export function AvisoError({ mensaje }: { mensaje: string }) {
  if (!mensaje) return null;
  return (
    <p className="aviso aviso-error" role="alert">
      {mensaje}
    </p>
  );
}

interface PropsModal {
  titulo: string;
  children: ReactNode;
  alCerrar: () => void;
  ancho?: boolean;
}

// Ventana sobre la pantalla. Se cierra con Escape; al cerrarse, el foco vuelve a donde estaba.
export function Modal({ titulo, children, alCerrar, ancho }: PropsModal) {
  const ref = useRef<HTMLDivElement>(null);
  const cerrar = useRef(alCerrar);
  cerrar.current = alCerrar;
  const idTitulo = useId();

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const caja = ref.current;
    const primero =
      caja?.querySelector<HTMLElement>('[data-foco]') ??
      caja?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select, textarea') ??
      caja?.querySelector<HTMLElement>('button');
    primero?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current();
    };
    document.addEventListener('keydown', tecla);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = overflow;
      if (anterior && typeof anterior.focus === 'function') anterior.focus();
    };
  }, []);

  return (
    <div className="modal-fondo">
      <div ref={ref} className={ancho ? 'modal modal-ancho' : 'modal'} role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
        <h2 id={idTitulo}>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

interface PropsConfirmar {
  titulo: string;
  children?: ReactNode;
  textoSi: string;
  textoNo: string;
  peligro?: boolean;
  alConfirmar: () => Promise<void> | void;
  alCerrar: () => void;
}

export function Confirmar({ titulo, children, textoSi, textoNo, peligro, alConfirmar, alCerrar }: PropsConfirmar) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const si = async () => {
    setOcupado(true);
    setError('');
    try {
      await alConfirmar();
    } catch (e) {
      // Las pantallas suelen avisar sus propios errores; si alguno se escapa, se muestra acá en vez de perderse.
      if (!(e instanceof ErrorApi)) console.error(e);
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Modal titulo={titulo} alCerrar={alCerrar}>
      {children}
      <AvisoError mensaje={error} />
      <div className="modal-acciones">
        <button type="button" className={peligro ? 'btn btn-peligro' : 'btn btn-amarillo'} onClick={si} disabled={ocupado}>
          {textoSi}
        </button>
        <button type="button" className="btn btn-borde" onClick={alCerrar} data-foco>
          {textoNo}
        </button>
      </div>
    </Modal>
  );
}

interface PropsClave {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  autoComplete: string;
  autoFocus?: boolean;
}

// Campo de contraseña con el botón Mostrar / Ocultar.
export function CampoClave({ etiqueta, valor, alCambiar, autoComplete, autoFocus }: PropsClave) {
  const [ver, setVer] = useState(false);
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="clave">
        <input
          id={id}
          className="control"
          type={ver ? 'text' : 'password'}
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
        />
        <button type="button" onClick={() => setVer(!ver)} aria-pressed={ver}>
          {ver ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
    </div>
  );
}

export function EtiquetaEstado({ estado }: { estado: string }) {
  const clase =
    estado === 'PENDIENTE' ? 'etiqueta etiqueta-alerta' : estado === 'RECIBIDA' ? 'etiqueta etiqueta-ok' : 'etiqueta';
  return <span className={clase}>{estado}</span>;
}

// Para buscar mientras se escribe sin pedirle algo al servidor con cada tecla.
export function useDemorado<T>(valor: T, ms = 250): T {
  const [demorado, setDemorado] = useState(valor);
  useEffect(() => {
    const t = window.setTimeout(() => setDemorado(valor), ms);
    return () => window.clearTimeout(t);
  }, [valor, ms]);
  return demorado;
}
