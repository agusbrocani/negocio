// Configuración leída de las variables de entorno (ver .env.example en la raíz).
const entorno = process.env;

export const config = {
  puerto: Number(entorno.PORT ?? 3000),
  databaseUrl: entorno.DATABASE_URL ?? 'postgres://cerrajeria:cerrajeria@localhost:5433/cerrajeria',
  zonaHoraria: entorno.ZONA_HORARIA ?? 'America/Argentina/Buenos_Aires',
  negocio: entorno.NEGOCIO_NOMBRE ?? 'Cerrajería Oscar',
  // Dirección con la que se arman los enlaces de los mails. Vacía: se usa la dirección desde la que se entró.
  appUrl: (entorno.APP_URL ?? '').replace(/\/+$/, ''),
  // true sólo si la app se sirve por https; en la red del local se entra por http.
  cookieSegura: entorno.COOKIE_SECURE === 'true',
  diasSesion: Number(entorno.DIAS_SESION ?? 30),
  sembrarDemo: entorno.SEED_DEMO === 'true',
  smtp: {
    host: entorno.SMTP_HOST ?? 'localhost',
    port: Number(entorno.SMTP_PORT ?? 1025),
    secure: entorno.SMTP_SECURE === 'true',
    user: entorno.SMTP_USER ?? '',
    pass: entorno.SMTP_PASS ?? '',
    from: entorno.SMTP_FROM ?? 'Cerrajería Oscar <no-responder@cerrajeria.local>',
  },
};
