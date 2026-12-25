import { Link } from 'react-router';
import { useDatos } from '../api';
import { Cargando, ErrorCarga } from '../componentes/comunes';
import { diaRelativo, diaTrabajo, isoLocal, plata } from '../formato';
import { ESTADOS_TRABAJO, type Trabajo } from '../tipos';

// "Va Agustín", "La hace Vendedor", "La hizo Agustín": quién se ocupa según cómo viene el trabajo.
function quien(t: Trabajo): string {
  if (!t.responsable) return 'Sin asignar';
  if (t.estado === 'Pendiente') return t.tipo === 'A domicilio' ? `Va ${t.responsable}` : `La hace ${t.responsable}`;
  if (t.estado === 'En curso') return `La hace ${t.responsable}`;
  if (t.estado === 'Entregado' && t.tipo === 'A domicilio') return `Fue ${t.responsable}`;
  return `La hizo ${t.responsable}`;
}

function cuandoTrabajo(t: Trabajo): string {
  if (t.estado === 'Entregado' && t.entregado_en) return `Entregado ${diaRelativo(isoLocal(new Date(t.entregado_en))).toLowerCase()}`;
  if (t.estado === 'Listo' && t.tipo === 'En el local') return t.dia ? `Retira ${diaTrabajo(t.dia, t.hora).toLowerCase()}` : 'Listo para retirar';
  return diaTrabajo(t.dia, t.hora);
}

export function Trabajos() {
  const datos = useDatos<Trabajo[]>('/trabajos');

  return (
    <>
      <div className="encabezado">
        <h1>Trabajos</h1>
        <div className="acciones">
          <Link to="/pagos" className="btn btn-borde">
            Registrar Pago
          </Link>
          <Link to="/trabajos/nuevo" className="btn btn-amarillo">
            Nuevo trabajo
          </Link>
        </div>
      </div>
      {datos.error && <ErrorCarga mensaje={datos.error} reintentar={datos.recargar} />}
      {!datos.datos && !datos.error && <Cargando />}
      {datos.datos && (
        <div className="tablero">
          {ESTADOS_TRABAJO.map((estado) => {
            const lista = datos.datos!.filter((t) => t.estado === estado);
            return (
              <section key={estado} className="columna" aria-label={estado}>
                <div className="columna-titulo">
                  <h2>{estado}</h2>
                  <span className="etiqueta">{lista.length}</span>
                </div>
                {lista.length === 0 && <p className="nota">Nada por ahora.</p>}
                {lista.map((t) => (
                  <article key={t.id} className={`ficha ficha-${estado.replace(' ', '-')}`}>
                    <Link to={`/trabajos/${t.id}`} className="titulo">
                      {t.descripcion}
                    </Link>
                    {t.cliente && <span>{t.cliente}</span>}
                    <span className="dato">{t.tipo === 'A domicilio' ? t.direccion || 'A domicilio' : 'En el local'}</span>
                    <span className="dato">{cuandoTrabajo(t)}</span>
                    <span className="dato">{quien(t)}</span>
                    <div className="ficha-pie">
                      {t.saldo !== null && t.saldo > 0 ? (
                        <>
                          <strong>Debe {plata(t.saldo)}</strong>
                          <Link to={`/pagos?trabajo=${t.id}`} className="btn btn-chico btn-borde">
                            Cobrar
                          </Link>
                        </>
                      ) : t.presupuesto === null ? (
                        <span className="nota">Sin presupuesto</span>
                      ) : (
                        <span className="etiqueta etiqueta-ok">Pagado</span>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
