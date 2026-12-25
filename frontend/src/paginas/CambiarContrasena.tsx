import { useState, type FormEvent } from 'react';
import { api, mensajeDe } from '../api';
import { useAvisar } from '../avisos';
import { AvisoError, CampoClave } from '../componentes/comunes';

export function CambiarContrasena() {
  const avisar = useAvisar();
  const [d, setD] = useState({ actual: '', nueva: '', nueva2: '' });
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const cambiar = (campo: keyof typeof d) => (v: string) => {
    setD({ ...d, [campo]: v });
    setError('');
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!d.actual || !d.nueva || !d.nueva2) {
      setError('Completá las tres contraseñas.');
      return;
    }
    setOcupado(true);
    try {
      const r = await api.post<{ mensaje: string }>('/auth/cambiar-clave', d);
      avisar(r.mensaje);
      setD({ actual: '', nueva: '', nueva2: '' });
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <h1>Cambiar Contraseña</h1>
      <form className="tarjeta" style={{ maxWidth: 520 }} onSubmit={enviar} noValidate>
        <AvisoError mensaje={error} />
        <CampoClave etiqueta="Contraseña actual" valor={d.actual} alCambiar={cambiar('actual')} autoComplete="current-password" autoFocus />
        <CampoClave etiqueta="Contraseña nueva" valor={d.nueva} alCambiar={cambiar('nueva')} autoComplete="new-password" />
        <CampoClave etiqueta="Repetir contraseña nueva" valor={d.nueva2} alCambiar={cambiar('nueva2')} autoComplete="new-password" />
        <p className="nota">Tiene que tener al menos 8 caracteres. Las sesiones abiertas en otras computadoras se cierran.</p>
        <button type="submit" className="btn btn-amarillo" style={{ alignSelf: 'flex-start' }} disabled={ocupado}>
          Guardar contraseña
        </button>
      </form>
    </>
  );
}
