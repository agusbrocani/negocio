import { describe, expect, it, vi } from 'vitest';

const { createTransport, sendMail } = vi.hoisted(() => {
  const sendMail = vi.fn(async () => ({}));
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock('nodemailer', () => ({ default: { createTransport } }));

async function importarMail() {
  vi.resetModules();
  return import('../src/mail.js');
}

describe('enviarMail', () => {
  it('sin usuario de SMTP manda sin autenticarse (el buzón de prueba)', async () => {
    vi.stubEnv('SMTP_HOST', 'correo');
    vi.stubEnv('SMTP_PORT', '1025');
    vi.stubEnv('SMTP_USER', undefined);
    vi.stubEnv('SMTP_FROM', 'Cerrajería <no-responder@cerrajeria.local>');
    const { enviarMail } = await importarMail();
    await enviarMail('ana@ejemplo.com', 'Asunto', 'Cuerpo del mail');
    expect(createTransport).toHaveBeenLastCalledWith({ host: 'correo', port: 1025, secure: false, auth: undefined });
    expect(sendMail).toHaveBeenLastCalledWith({
      from: 'Cerrajería <no-responder@cerrajeria.local>',
      to: 'ana@ejemplo.com',
      subject: 'Asunto',
      text: 'Cuerpo del mail',
    });
  });

  it('con usuario de SMTP se autentica con el proveedor de correo', async () => {
    vi.stubEnv('SMTP_HOST', 'smtp.gmail.com');
    vi.stubEnv('SMTP_PORT', '465');
    vi.stubEnv('SMTP_SECURE', 'true');
    vi.stubEnv('SMTP_USER', 'caja@gmail.com');
    vi.stubEnv('SMTP_PASS', 'clave de aplicación');
    await importarMail();
    expect(createTransport).toHaveBeenLastCalledWith({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: 'caja@gmail.com', pass: 'clave de aplicación' },
    });
  });

  it('si el servidor de correo falla, el error sigue de largo', async () => {
    const { enviarMail } = await importarMail();
    sendMail.mockRejectedValueOnce(new Error('sin conexión'));
    await expect(enviarMail('a@b.com', 'x', 'y')).rejects.toThrow('sin conexión');
  });
});
