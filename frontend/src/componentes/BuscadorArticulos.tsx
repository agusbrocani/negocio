import { useEffect, useId, useRef, useState } from 'react';
import { api, mensajeDe } from '../api';
import { precioTexto } from '../formato';
import type { Articulo } from '../tipos';

interface Props {
  etiqueta: string;
  alElegir: (a: Articulo) => void;
  // Parámetros extra para /articulos/buscar, como proveedor_id o productos=1.
  parametros?: string;
  filtrar?: (a: Articulo) => boolean;
  autoFocus?: boolean;
  ayuda?: string;
  detalle?: (a: Articulo) => string;
}

// Campo para buscar un artículo por nombre, código o código de barras y elegirlo de una lista.
export function BuscadorArticulos({ etiqueta, alElegir, parametros = '', filtrar, autoFocus, ayuda, detalle }: Props) {
  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState<Articulo[] | null>(null);
  const [activo, setActivo] = useState(-1);
  const [error, setError] = useState('');
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = texto.trim();
    if (!q) {
      setLista(null);
      return;
    }
    const control = new AbortController();
    const t = window.setTimeout(() => {
      api
        .get<Articulo[]>(`/articulos/buscar?q=${encodeURIComponent(q)}&limite=15${parametros ? '&' + parametros : ''}`, control.signal)
        .then((r) => {
          setLista(filtrar ? r.filter(filtrar) : r);
          setActivo(-1);
          setError('');
        })
        .catch((e: unknown) => {
          if (!control.signal.aborted) setError(mensajeDe(e));
        });
    }, 200);
    return () => {
      window.clearTimeout(t);
      control.abort();
    };
    // filtrar se pasa como función nueva en cada render: alcanza con reaccionar al texto.
  }, [texto, parametros]);

  // Al tocar fuera del buscador, la lista se cierra.
  useEffect(() => {
    if (!lista) return;
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setLista(null);
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [lista]);

  function elegir(a: Articulo) {
    alElegir(a);
    setTexto('');
    setLista(null);
  }

  function tecla(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!lista) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((i) => Math.min(lista.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const a = lista[activo] ?? (lista.length === 1 ? lista[0] : lista.find((x) => x.exacto));
      if (a) elegir(a);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setLista(null);
    }
  }

  const abierta = lista !== null;
  return (
    <div className="campo buscador" ref={caja}>
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        className="control"
        type="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={tecla}
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={abierta}
        aria-controls={`${id}-lista`}
        aria-activedescendant={activo >= 0 ? `${id}-${activo}` : undefined}
      />
      {ayuda && <span className="ayuda">{ayuda}</span>}
      {error && <span className="ayuda" style={{ color: 'var(--error)' }}>{error}</span>}
      {abierta && (
        <ul className="buscador-lista" id={`${id}-lista`} role="listbox">
          {lista.length === 0 && <li className="sin-resultados">No hay artículos con ese nombre o código.</li>}
          {lista.map((a, i) => (
            <li
              key={a.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === activo}
              className={i === activo ? 'activa' : undefined}
              onMouseDown={(e) => {
                e.preventDefault();
                elegir(a);
              }}
            >
              <span>
                {a.codigo ? `${a.codigo} · ` : ''}
                {a.nombre}
              </span>
              <span className="extra">{detalle ? detalle(a) : precioTexto(a.precio)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
