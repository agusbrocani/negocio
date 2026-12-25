import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, mensajeDe, useDatos } from '../api';
import { useAvisar } from '../avisos';
import { Cargando, Confirmar, ErrorCarga } from '../componentes/comunes';
import { articuloVacio, estadoDesde, FormularioArticulo, type DatosArticulo } from '../componentes/FormularioArticulo';
import { cuando, plata, precioTexto } from '../formato';
import type { ArticuloCompleto, CambioPrecio } from '../tipos';

export function Articulo() {
  const { id } = useParams();
  const nuevo = !id;
  const navegar = useNavigate();
  const avisar = useAvisar();
  const articulo = useDatos<ArticuloCompleto>(nuevo ? null : `/articulos/${id}`);
  const precios = useDatos<CambioPrecio[]>(nuevo ? null : `/articulos/${id}/precios`);
  const [baja, setBaja] = useState(false);

  async function guardar(d: DatosArticulo) {
    try {
      const r = nuevo
        ? await api.post<{ mensaje: string }>('/articulos', d)
        : await api.put<{ mensaje: string }>(`/articulos/${id}`, d);
      avisar(r.mensaje);
      navegar('/articulos');
    } catch (e) {
      throw new Error(mensajeDe(e));
    }
  }

  async function cambiarActivo(a: ArticuloCompleto) {
    try {
      const r = await api.post<{ mensaje: string }>(`/articulos/${id}/${a.activo ? 'baja' : 'reactivar'}`);
      avisar(r.mensaje);
      setBaja(false);
      if (a.activo) navegar('/articulos');
      else articulo.recargar();
    } catch (e) {
      setBaja(false);
      avisar(mensajeDe(e), 'error');
    }
  }

  if (articulo.error) return <ErrorCarga mensaje={articulo.error} reintentar={articulo.recargar} />;
  if (!nuevo && !articulo.datos) return <Cargando />;
  const a = articulo.datos;

  return (
    <>
      <div className="encabezado">
        <h1>{a ? a.nombre : 'Nuevo artículo'}</h1>
        {a && !a.activo && <span className="etiqueta etiqueta-error">DADO DE BAJA</span>}
      </div>
      <FormularioArticulo
        key={a ? `${a.id}-${a.activo}` : 'nuevo'}
        inicial={a ? estadoDesde(a) : articuloVacio()}
        idArticulo={a?.id}
        alGuardar={guardar}
        acciones={
          <>
            <Link to="/articulos" className="btn btn-borde">
              Cancelar
            </Link>
            {a && (
              <button type="button" className={a.activo ? 'btn btn-peligro' : 'btn btn-borde'} onClick={() => setBaja(true)}>
                {a.activo ? 'Dar de baja' : 'Reactivar'}
              </button>
            )}
          </>
        }
      />

      {precios.datos && precios.datos.length > 0 && (
        <section className="columna">
          <h2>Cambios de precio</h2>
          <div className="tabla-caja">
            <table className="tabla tabla-media">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th className="num">Costo antes</th>
                  <th className="num">Costo después</th>
                  <th className="num">Precio antes</th>
                  <th className="num">Precio después</th>
                  <th>Quién</th>
                </tr>
              </thead>
              <tbody>
                {precios.datos.map((p, i) => (
                  <tr key={i}>
                    <td>{cuando(p.fecha)}</td>
                    <td className="num">{plata(p.costo_antes) || '—'}</td>
                    <td className="num">{plata(p.costo_despues) || '—'}</td>
                    <td className="num">{p.precio_antes === null ? '—' : precioTexto(p.precio_antes)}</td>
                    <td className="num">{precioTexto(p.precio_despues)}</td>
                    <td>
                      {p.quien ?? '—'}, {p.origen}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {baja && a && (
        <Confirmar
          titulo={a.activo ? `¿Dar de baja ${a.nombre}?` : `¿Reactivar ${a.nombre}?`}
          textoSi={a.activo ? 'Dar de baja' : 'Reactivar'}
          textoNo="Volver"
          peligro={a.activo}
          alConfirmar={() => cambiarActivo(a)}
          alCerrar={() => setBaja(false)}
        >
          <p>
            {a.activo
              ? 'Deja de aparecer en Registrar Venta y en las búsquedas. Las ventas que ya tuvo no cambian. Se puede reactivar.'
              : 'Vuelve a aparecer en Registrar Venta y en las búsquedas.'}
          </p>
        </Confirmar>
      )}
    </>
  );
}
