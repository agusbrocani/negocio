import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { leerNumero, numeroATexto, plata, redondear2 } from '../formato';
import { MEDIOS, type Medio, type Pago } from '../tipos';
import { Confirmar } from './comunes';

interface Props {
  total: number;
  alCobrar: (pagos: Pago[]) => void;
  deshabilitado?: boolean;
  textoDividido?: string;
}

const vacios = (): Record<Medio, string> => ({ Efectivo: '', Transferencia: '', Tarjeta: '' });

// Un toque en el medio cobra todo con ese medio; "Dividir pago" reparte el total entre varios.
// Antes de cobrar se pide confirmación, mostrando cuánto se cobra con cada medio.
export function Cobro({ total, alCobrar, deshabilitado, textoDividido = 'Cobrar' }: Props) {
  const [dividir, setDividir] = useState(false);
  const [montos, setMontos] = useState(vacios);
  const [porConfirmar, setPorConfirmar] = useState<Pago[] | null>(null);
  // Medio al que se le acaba de proponer el monto y todavía no se tocó.
  const recienPropuesto = useRef<Medio | null>(null);
  const sinTotal = deshabilitado || total <= 0;

  const confirmacion = porConfirmar && (
    <Confirmar
      titulo="¿Confirmás el pago?"
      textoSi="Confirmar"
      textoNo="Volver"
      alConfirmar={() => {
        setPorConfirmar(null);
        alCobrar(porConfirmar);
      }}
      alCerrar={() => setPorConfirmar(null)}
    >
      <div className="numeros">
        {porConfirmar.map((p) => (
          <div key={p.medio} className={porConfirmar.length === 1 ? 'numero numero-destacado' : 'numero'}>
            <span className="rotulo">{p.medio}</span>
            <span className="valor">{plata(p.monto)}</span>
          </div>
        ))}
        {porConfirmar.length > 1 && (
          <div className="numero numero-destacado">
            <span className="rotulo">Total</span>
            <span className="valor">{plata(redondear2(porConfirmar.reduce((t, p) => t + p.monto, 0)))}</span>
          </div>
        )}
      </div>
    </Confirmar>
  );

  if (!dividir) {
    return (
      <div className="cobro">
        <div className="cobro-medios">
          {MEDIOS.map((m) => (
            <button key={m} type="button" className="btn btn-amarillo btn-grande" disabled={sinTotal} onClick={() => setPorConfirmar([{ medio: m, monto: total }])}>
              {m}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-borde" disabled={sinTotal} onClick={() => setDividir(true)}>
          Dividir pago
        </button>
        {confirmacion}
      </div>
    );
  }

  const leidos = MEDIOS.map((m) => ({ medio: m, texto: montos[m], monto: leerNumero(montos[m]) }));
  const invalido = leidos.some((l) => l.texto.trim() !== '' && (l.monto == null || l.monto < 0));
  const pagos: Pago[] = leidos.filter((l) => (l.monto ?? 0) > 0).map((l) => ({ medio: l.medio, monto: l.monto as number }));
  const suma = redondear2(pagos.reduce((t, p) => t + p.monto, 0));
  const diferencia = redondear2(total - suma);
  const completo = !invalido && pagos.length > 0 && Math.abs(diferencia) < 0.01;

  let estado = 'Completo';
  let clase = 'aviso aviso-ok';
  if (invalido) {
    estado = 'Hay un monto que no es válido.';
    clase = 'aviso aviso-error';
  } else if (total <= 0) {
    // Sin total (venta vacía o monto a cobrar no válido) no hay reparto que completar.
    estado = 'No hay nada para cobrar.';
    clase = 'aviso aviso-alerta';
  } else if (diferencia > 0.009) {
    estado = `Falta ${plata(diferencia)}`;
    clase = 'aviso aviso-alerta';
  } else if (diferencia < -0.009) {
    estado = `Sobra ${plata(-diferencia)}`;
    clase = 'aviso aviso-error';
  }

  return (
    <div className="cobro">
      {MEDIOS.map((m) => (
        <label key={m} className="cobro-medio">
          <span>{m}</span>
          <input
            className="control control-numero"
            inputMode="decimal"
            value={montos[m]}
            placeholder="$0"
            onFocus={(e) => {
              // Con un monto ya cargado, al pasar a otro medio vacío se propone lo que falta. Queda seleccionado:
              // si se escribe otro monto, reemplaza al propuesto. Se carga en el momento para poder seleccionarlo.
              if (montos[m].trim() === '' && !invalido && pagos.length > 0 && diferencia > 0.009) {
                flushSync(() => setMontos({ ...montos, [m]: numeroATexto(diferencia) }));
                e.currentTarget.select();
                recienPropuesto.current = m;
              }
            }}
            onMouseUp={(e) => {
              // Al entrar con el mouse, el clic deja el cursor y deshace la selección: se vuelve a seleccionar, una sola vez.
              if (recienPropuesto.current === m) {
                e.preventDefault();
                e.currentTarget.select();
              }
              recienPropuesto.current = null;
            }}
            onKeyDown={() => {
              recienPropuesto.current = null;
            }}
            onChange={(e) => setMontos({ ...montos, [m]: e.target.value })}
          />
        </label>
      ))}
      <p className={clase} aria-live="polite">
        {estado}
      </p>
      <button type="button" className="btn btn-amarillo btn-grande" disabled={!completo || deshabilitado} onClick={() => setPorConfirmar(pagos)}>
        {textoDividido}
      </button>
      <button
        type="button"
        className="btn-link"
        onClick={() => {
          setDividir(false);
          setMontos(vacios());
        }}
      >
        Volver a un solo medio
      </button>
      {confirmacion}
    </div>
  );
}
