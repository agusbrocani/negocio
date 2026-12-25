-- Al registrarse hay que confirmar el mail con el enlace que llega por mail. Hasta entonces, la cuenta no entra.

-- Cuándo confirmó su mail cada cuenta. Vacío: todavía no lo confirmó.
ALTER TABLE usuarios ADD COLUMN mail_confirmado_en TIMESTAMPTZ;

-- Las cuentas que ya existían quedan confirmadas: ya venían usando la app.
UPDATE usuarios SET mail_confirmado_en = creado_en;

-- Los enlaces para confirmar el mail, como los de recuperaciones: se guarda el hash del código, no el código.
CREATE TABLE confirmaciones (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  INT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira_en   TIMESTAMPTZ NOT NULL,
  usada_en    TIMESTAMPTZ
);
