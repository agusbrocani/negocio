import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { desdeISO, formatearFecha, hoyISO, isoATexto, leerFecha } from '../formato';

interface Props {
  etiqueta: string;
  /** La fecha como "AAAA-MM-DD", o "" si no hay. */
  valor: string;
  alCambiar: (iso: string) => void;
  min?: string;
  max?: string;
  /** Clases del contenedor: por defecto "campo". */
  className?: string;
  style?: CSSProperties;
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const SEMANA = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const ANCHO_CALENDARIO = 300;

const dos = (n: number) => String(n).padStart(2, '0');

// "2026-12" más n meses.
function sumarMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a!, m! - 1 + n, 1);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
}

// Campo de fecha que siempre se ve como DD/MM/AAAA, sin importar el idioma del navegador.
// Se escribe (las barras se ponen solas) o se elige en el calendario.
export function CampoFecha({ etiqueta, valor, alCambiar, min, max, className = 'campo', style }: Props) {
  const id = useId();
  const [texto, setTexto] = useState(() => isoATexto(valor));
  const [mes, setMes] = useState<string | null>(null);
  const [derecha, setDerecha] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const hoy = hoyISO();

  const enRango = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const leida = leerFecha(texto);
  const invalido = texto.length === 10 && (leida === null || !enRango(leida));

  // Si la fecha cambia desde afuera, se muestra la nueva.
  useEffect(() => {
    setTexto((t) => (leerFecha(t) === valor ? t : isoATexto(valor)));
  }, [valor]);

  const abierto = mes !== null;
  useEffect(() => {
    if (!abierto) return;
    // Al abrir, el foco va al día elegido, o a hoy, o al primer día que se puede elegir.
    const dias = caja.current!.querySelector('.calendario-dias')!;
    const dia =
      dias.querySelector<HTMLButtonElement>('[aria-pressed="true"]:not(:disabled)') ??
      dias.querySelector<HTMLButtonElement>('[aria-current="date"]:not(:disabled)') ??
      dias.querySelector<HTMLButtonElement>('button:not(:disabled)');
    dia?.focus();
    const afuera = (e: MouseEvent) => {
      if (!caja.current!.contains(e.target as Node)) setMes(null);
    };
    document.addEventListener('mousedown', afuera);
    return () => document.removeEventListener('mousedown', afuera);
  }, [abierto]);

  function escribir(entrada: string) {
    const t = formatearFecha(entrada);
    setTexto(t);
    const iso = leerFecha(t);
    if (t === '') alCambiar('');
    else if (iso && enRango(iso)) alCambiar(iso);
  }

  function abrir() {
    if (abierto) {
      setMes(null);
      return;
    }
    // El calendario se abre hacia la izquierda si a la derecha no entra.
    setDerecha(caja.current!.getBoundingClientRect().left + ANCHO_CALENDARIO > window.innerWidth);
    let base = valor || hoy;
    if (max && base > max) base = max;
    if (min && base < min) base = min;
    setMes(base.slice(0, 7));
  }

  function cerrar() {
    setMes(null);
    boton.current!.focus();
  }

  function elegir(iso: string) {
    setTexto(isoATexto(iso));
    alCambiar(iso);
    cerrar();
  }

  let calendario = null;
  if (mes !== null) {
    const primero = desdeISO(`${mes}-01`);
    const vacios = (primero.getDay() + 6) % 7;
    const cantidad = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate();
    const anterior = sumarMeses(mes, -1);
    const siguiente = sumarMeses(mes, 1);
    calendario = (
      <div
        className={derecha ? 'calendario calendario-derecha' : 'calendario'}
        role="dialog"
        aria-label={`Calendario: ${etiqueta}`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') cerrar();
        }}
      >
        <div className="calendario-mes">
          <button type="button" aria-label="Mes anterior" disabled={!!min && anterior < min.slice(0, 7)} onClick={() => setMes(anterior)}>
            ‹
          </button>
          <span aria-live="polite">
            {MESES[primero.getMonth()]} {primero.getFullYear()}
          </span>
          <button type="button" aria-label="Mes siguiente" disabled={!!max && siguiente > max.slice(0, 7)} onClick={() => setMes(siguiente)}>
            ›
          </button>
        </div>
        <div className="calendario-semana" aria-hidden="true">
          {SEMANA.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        <div className="calendario-dias">
          {Array.from({ length: vacios }, (_, i) => (
            <span key={`v${i}`} />
          ))}
          {Array.from({ length: cantidad }, (_, i) => {
            const iso = `${mes}-${dos(i + 1)}`;
            return (
              <button
                key={iso}
                type="button"
                aria-label={isoATexto(iso)}
                aria-pressed={iso === valor}
                aria-current={iso === hoy ? 'date' : undefined}
                disabled={!enRango(iso)}
                onClick={() => elegir(iso)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={className} style={style}>
      <label className="rotulo" htmlFor={id}>
        {etiqueta}
      </label>
      <div className="fecha" ref={caja}>
        <input
          id={id}
          className="control"
          inputMode="numeric"
          placeholder="DD/MM/AAAA"
          value={texto}
          aria-invalid={invalido}
          onChange={(e) => escribir(e.target.value)}
          onBlur={() => {
            // Si quedó a medio escribir o no es válida, vuelve a mostrar la fecha que vale.
            if (texto !== isoATexto(valor)) setTexto(isoATexto(valor));
          }}
        />
        <button ref={boton} type="button" className="fecha-boton" aria-label="Abrir calendario" title="Abrir calendario" aria-expanded={abierto} onClick={abrir}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        {calendario}
      </div>
    </div>
  );
}
