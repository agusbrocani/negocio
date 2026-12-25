import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Tipo = 'ok' | 'error';
type Avisar = (texto: string, tipo?: Tipo) => void;

const Contexto = createContext<Avisar>(() => undefined);

let siguiente = 0;

// Mensajes cortos que aparecen abajo y se van solos: "Venta registrada", "Precio actualizado".
export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<{ id: number; texto: string; tipo: Tipo }[]>([]);

  const avisar = useCallback<Avisar>((texto, tipo = 'ok') => {
    const id = ++siguiente;
    setLista((l) => [...l.slice(-2), { id, texto, tipo }]);
    window.setTimeout(() => setLista((l) => l.filter((m) => m.id !== id)), tipo === 'error' ? 7000 : 4500);
  }, []);

  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div className="mensajes" role="status" aria-live="polite">
        {lista.map((m) => (
          <div key={m.id} className={m.tipo === 'error' ? 'mensaje mensaje-error' : 'mensaje'}>
            {m.texto}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useAvisar = () => useContext(Contexto);
