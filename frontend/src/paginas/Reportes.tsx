import { useState } from 'react';
import { useDatos } from '../api';
import { Cargando, ErrorCarga } from '../componentes/comunes';
import { DIAS_CORTOS, desdeISO, fechaCorta, hoyISO, plata, sumarDias } from '../formato';
import { MEDIOS, type Medio } from '../tipos';

interface Reporte {
  desde: string;
  hasta: string;
  ventas: number;
  ganancia: number;
  sinCosto: number;
  cobrosTrabajos: number;
  porDia: { dia: string; total: number }[];
  porMedio: Record<Medio, number>;
  masVendidos: { nombre: string; no_cargado: boolean; cantidad: number; ventas: number; ganancia: number | null }[];
}

type Periodo = 'hoy' | 'semana' | 'mes' | '30' | 'elegir';

function rango(p: Periodo, desde: string, hasta: string): [string, string] {
  const hoy = hoyISO();
  if (p === 'hoy') return [hoy, hoy];
  if (p === 'semana') return [sumarDias(hoy, -((desdeISO(hoy).getDay() + 6) % 7)), hoy];
  if (p === 'mes') return [hoy.slice(0, 8) + '01', hoy];
  if (p === '30') return [sumarDias(hoy, -29), hoy];
  return [desde || hoy, hasta || hoy];
}

// Marcas del eje: números redondos ($0, $50 mil, $100 mil).
function marcas(maximo: number): number[] {
  if (maximo <= 0) return [0];
  const crudo = maximo / 4;
  const potencia = Math.pow(10, Math.floor(Math.log10(crudo)));
  const paso = [1, 2, 2.5, 5].map((m) => m * potencia).find((s) => s >= crudo) ?? 10 * potencia;
  const lista: number[] = [];
  for (let v = 0; v < maximo + paso; v += paso) lista.push(v);
  return lista;
}

function compacto(n: number): string {
  if (n >= 1_000_000) return `$${String(Math.round(n / 100_000) / 10).replace('.', ',')} M`;
  if (n >= 10_000) return `$${Math.round(n / 1000)} mil`;
  return plata(n);
}

const nombreDia = (iso: string) => `${DIAS_CORTOS[desdeISO(iso).getDay()]} ${fechaCorta(iso)}`;

function VentasPorDia({ dias }: { dias: Reporte['porDia'] }) {
  const [enfocado, setEnfocado] = useState<number | null>(null);
  const [tabla, setTabla] = useState(false);
  const maximo = Math.max(0, ...dias.map((d) => d.total));
  const escala = marcas(maximo);
  const tope = escala[escala.length - 1] || 1;
  const iMax = dias.findIndex((d) => d.total === maximo && maximo > 0);
  const hoy = hoyISO();
  const cada = dias.length > 16 ? Math.ceil(dias.length / 12) : 1;
  const etiquetaX = (iso: string) => (dias.length <= 10 ? DIAS_CORTOS[desdeISO(iso).getDay()] : String(desdeISO(iso).getDate()));

  return (
    <figure className="tarjeta grafico" style={{ margin: 0 }}>
      <div className="encabezado" style={{ minHeight: 0 }}>
        <figcaption>
          <h2>Ventas por día</h2>
        </figcaption>
        <button type="button" className="btn-link" onClick={() => setTabla(!tabla)} aria-pressed={tabla}>
          {tabla ? 'Ver gráfico' : 'Ver como tabla'}
        </button>
      </div>
      {tabla ? (
        <div className="tabla-caja" style={{ border: '1px solid var(--linea)', maxHeight: 420, overflowY: 'auto' }}>
          <table className="tabla">
            <thead>
              <tr>
                <th>Día</th>
                <th className="num">Ventas</th>
              </tr>
            </thead>
            <tbody>
              {dias.map((d) => (
                <tr key={d.dia}>
                  <td>{nombreDia(d.dia)}</td>
                  <td className="num">{plata(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grafico-cuerpo">
          <div className="grafico-area" onMouseLeave={() => setEnfocado(null)}>
            {escala.map((v) => (
              <div key={v} className="grafico-linea" style={{ bottom: `${(v / tope) * 100}%` }}>
                <span className="grafico-tick">{compacto(v)}</span>
              </div>
            ))}
            {dias.map((d, i) => {
              const alto = (Math.max(0, d.total) / tope) * 100;
              const lado = i < 2 ? 'izquierda' : i > dias.length - 3 ? 'derecha' : '';
              return (
                <div
                  key={d.dia}
                  className="grafico-columna"
                  tabIndex={0}
                  role="img"
                  aria-label={`${nombreDia(d.dia)}: ${plata(d.total)}`}
                  onMouseEnter={() => setEnfocado(i)}
                  onFocus={() => setEnfocado(i)}
                  onBlur={() => setEnfocado(null)}
                >
                  {i === iMax && enfocado !== i && (
                    <span className="grafico-valor" style={{ bottom: `calc(${alto}% + 4px)` }}>
                      {plata(d.total)}
                    </span>
                  )}
                  <span className={enfocado === i ? 'grafico-barra activa' : 'grafico-barra'} style={{ height: `${alto}%` }} />
                  {enfocado === i && (
                    <span className={`grafico-globo ${lado}`} style={{ bottom: `calc(${alto}% + 8px)` }}>
                      <strong>{plata(d.total)}</strong>
                      <span>
                        {d.dia === hoy ? 'Hoy' : nombreDia(d.dia)}
                      </span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="grafico-eje-x" aria-hidden="true">
            {dias.map((d, i) => (
              <span key={d.dia}>{i % cada === 0 ? (d.dia === hoy && dias.length <= 10 ? 'Hoy' : etiquetaX(d.dia)) : ''}</span>
            ))}
          </div>
        </div>
      )}
    </figure>
  );
}

function PorMedio({ porMedio }: { porMedio: Record<Medio, number> }) {
  const filas = MEDIOS.map((m) => ({ medio: m, total: porMedio[m] ?? 0 })).sort((a, b) => b.total - a.total);
  const maximo = Math.max(1, ...filas.map((f) => f.total));
  return (
    <section className="tarjeta">
      <h2>Por medio de pago</h2>
      <div className="medios">
        {filas.map((f) => (
          <div key={f.medio} className="medio-fila">
            <span>{f.medio}</span>
            <span className="medio-zona">
              <span className="medio-barra" style={{ width: `${(Math.max(0, f.total) / maximo) * 72}%` }} />
              <span className="medio-monto">{plata(f.total)}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Reportes() {
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const hoy = hoyISO();
  const [desde, setDesde] = useState(sumarDias(hoy, -6));
  const [hasta, setHasta] = useState(hoy);
  const [d1, d2] = rango(periodo, desde, hasta);
  const invalido = periodo === 'elegir' && d1 > d2;
  const datos = useDatos<Reporte>(invalido ? null : `/reportes?desde=${d1}&hasta=${d2}`);
  const r = datos.datos;

  return (
    <>
      <h1>Reportes</h1>
      <div className="campos" style={{ alignItems: 'flex-end' }}>
        <label className="campo campo-chico">
          <span className="rotulo">Período</span>
          <select className="control" value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
            <option value="hoy">Hoy</option>
            <option value="semana">Esta semana</option>
            <option value="mes">Este mes</option>
            <option value="30">Últimos 30 días</option>
            <option value="elegir">Elegir fechas</option>
          </select>
        </label>
        {periodo === 'elegir' ? (
          <>
            <label className="campo campo-chico">
              <span className="rotulo">Desde</span>
              <input className="control" type="date" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label className="campo campo-chico">
              <span className="rotulo">Hasta</span>
              <input className="control" type="date" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} />
            </label>
          </>
        ) : (
          <p className="nota" style={{ flex: '2 1 300px', paddingBottom: 14 }}>
            {d1 === d2 ? fechaCorta(d1) : `Del ${fechaCorta(d1)} al ${fechaCorta(d2)}`}
          </p>
        )}
      </div>
      {invalido && <p className="aviso aviso-error">La fecha desde tiene que ser anterior a la fecha hasta.</p>}
      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!r && !datos.error && !invalido && <Cargando />}
      {r && !invalido && (
        <div style={{ opacity: datos.cargando ? 0.5 : 1, transition: 'opacity 0.15s', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div className="numeros">
            <div className="numero numero-destacado">
              <span className="rotulo">Ventas</span>
              <span className="valor">{plata(r.ventas)}</span>
            </div>
            <div className="numero">
              <span className="rotulo">Ganancia</span>
              <span className="valor">{plata(r.ganancia)}</span>
            </div>
            <div className="numero">
              <span className="rotulo">Vendido sin costo cargado</span>
              <span className="valor">{plata(r.sinCosto)}</span>
            </div>
          </div>
          <p className="nota">
            {r.cobrosTrabajos !== 0 && `Incluye ${plata(r.cobrosTrabajos)} cobrados en trabajos. `}
            {r.sinCosto > 0 && 'Lo vendido sin costo no suma ganancia hasta que lo regularices.'}
          </p>
          {r.ventas === 0 && r.porDia.every((x) => x.total === 0) ? (
            <p className="vacio">No hubo ventas en este período.</p>
          ) : (
            <div className="cuadricula-reportes">
              {r.porDia.length > 1 ? <VentasPorDia dias={r.porDia} /> : <PorMedio porMedio={r.porMedio} />}
              {r.porDia.length > 1 && <PorMedio porMedio={r.porMedio} />}
            </div>
          )}
          {r.masVendidos.length > 0 && (
            <section className="columna">
              <h2>Lo más vendido</h2>
              <div className="tabla-caja">
                <table className="tabla tabla-angosta">
                  <thead>
                    <tr>
                      <th>Artículo o servicio</th>
                      <th className="num">Cantidad</th>
                      <th className="num">Ventas</th>
                      <th className="num">Ganancia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.masVendidos.map((m) => (
                      <tr key={m.nombre}>
                        <td>
                          {m.nombre} {m.no_cargado && <span className="etiqueta etiqueta-alerta">No cargado</span>}
                        </td>
                        <td className="num">{m.cantidad}</td>
                        <td className="num">{plata(m.ventas)}</td>
                        <td className="num">{m.ganancia === null ? 'Sin costo' : plata(m.ganancia)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
