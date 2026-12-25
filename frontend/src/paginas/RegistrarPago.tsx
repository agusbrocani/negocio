import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { Cobro } from '../componentes/Cobro';
import { AvisoError, Cargando, ErrorCarga } from '../componentes/comunes';
import { leerNumero, numeroATexto, plata } from '../formato';
import type { Pago, Trabajo } from '../tipos';

export function RegistrarPago() {
  const avisar = useAvisar();
  const [params, setParams] = useSearchParams();
  const elegido = Number(params.get('trabajo')) || null;
  const lista = useDatos<Trabajo[]>('/trabajos/con-saldo');
  const [monto, setMonto] = useState('');
  const [error, setError] = useState('');
  const [cobrando, setCobrando] = useState(false);
  const [cobros, setCobros] = useState(0);

  const t = lista.datos?.find((x) => x.id === elegido) ?? null;

  useEffect(() => {
    setMonto(t ? numeroATexto(t.saldo) : '');
    setError('');
  }, [t?.id, t?.saldo]);

  const valor = leerNumero(monto);
  const montoValido = valor !== null && valor > 0 && (t?.saldo == null || valor <= t.saldo + 0.009);

  async function cobrar(trabajo: Trabajo, pagos: Pago[]) {
    setCobrando(true);
    try {
      const r = await api.post<{ mensaje: string; saldo: number | null }>(`/trabajos/${trabajo.id}/pagos`, { pagos });
      avisar(r.mensaje);
      setCobros((n) => n + 1);
      if (r.saldo !== null && r.saldo <= 0) setParams({}, { replace: true });
      lista.recargar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setCobrando(false);
    }
  }

  return (
    <>
      <div className="encabezado">
        <h1>Registrar Pago</h1>
        <Link to="/trabajos" className="btn btn-borde">
          Volver a Trabajos
        </Link>
      </div>
      {lista.error && <ErrorCarga mensaje={lista.error} reintentar={lista.recargar} />}
      {!lista.datos && !lista.error && <Cargando />}
      {lista.datos && (
        <div className="dos-columnas">
          <section className="columna">
            <h2>Trabajos con saldo</h2>
            {lista.datos.length === 0 && <p className="vacio">No hay trabajos con saldo pendiente.</p>}
            <div className="lista-elegir">
              {lista.datos.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={x.id === elegido ? 'opcion elegida' : 'opcion'}
                  aria-pressed={x.id === elegido}
                  onClick={() => setParams({ trabajo: String(x.id) }, { replace: true })}
                >
                  <span>
                    <span className="que">{x.descripcion}</span>
                    <br />
                    <span className="quien">{x.cliente || 'Sin cliente'}</span>
                  </span>
                  <strong>{plata(x.saldo)}</strong>
                </button>
              ))}
            </div>
          </section>

          <section className="tarjeta">
            {!t ? (
              <p className="nota">Elegí un trabajo de la lista para cobrarlo.</p>
            ) : (
              <>
                <h2>
                  {t.descripcion}
                  {t.cliente ? ` · ${t.cliente}` : ''}
                </h2>
                <div className="numeros">
                  <div className="numero">
                    <span className="rotulo">Presupuesto</span>
                    <span className="valor">{plata(t.presupuesto)}</span>
                  </div>
                  <div className="numero">
                    <span className="rotulo">Ya pagó</span>
                    <span className="valor">{plata(t.pagado)}</span>
                  </div>
                  <div className="numero numero-destacado">
                    <span className="rotulo">Saldo</span>
                    <span className="valor">{plata(t.saldo)}</span>
                  </div>
                </div>
                <label className="campo" style={{ maxWidth: 320 }}>
                  <span className="rotulo">Monto a cobrar</span>
                  <input
                    className="control control-numero"
                    inputMode="decimal"
                    value={monto}
                    onChange={(e) => {
                      setMonto(e.target.value);
                      setError('');
                    }}
                    aria-invalid={!montoValido}
                  />
                  <span className="ayuda">Si deja una seña, poné ese monto.</span>
                </label>
                {monto.trim() !== '' && !montoValido && (
                  <p className="aviso aviso-error">
                    {valor !== null && valor > 0 ? `El monto es mayor que el saldo (${plata(t.saldo)}).` : 'Ingresá un monto mayor que cero.'}
                  </p>
                )}
                <AvisoError mensaje={error} />
                <Cobro
                  key={`${t.id}-${cobros}`}
                  total={montoValido ? (valor as number) : 0}
                  alCobrar={(pagos) => cobrar(t, pagos)}
                  deshabilitado={cobrando || !montoValido}
                  textoDividido="Cobrar"
                />
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
