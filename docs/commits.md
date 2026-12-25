# Nombres de los commits

Se usa [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/). Por defecto se escriben en español. Si se pide en inglés, va todo el mensaje en inglés.

```
tipo(alcance): descripción
```

## Tipo

| Tipo | Cuándo |
| --- | --- |
| `feat` | Algo nuevo |
| `fix` | Corrige un error |
| `docs` | Sólo documentación |
| `refactor` | Cambia por dentro y hace lo mismo |
| `test` | Sólo pruebas |
| `chore` | Configuración y mantenimiento |

## Alcance

La parte que cambia. Es opcional: si el cambio es general, se omite.

## Descripción

- Empieza con un verbo en minúscula. En español, en infinitivo: agregar, corregir, quitar. En inglés, en imperativo: add, fix, remove.
- Dice qué cambia, sin punto final y en 72 caracteres o menos toda la línea.
- Si el motivo no es obvio, va en el cuerpo, después de una línea en blanco.

Si el cambio rompe algo para quien ya lo usa, lleva `!` antes de los dos puntos y se explica en el cuerpo.

## Ejemplos

```
feat(login): agregar el inicio de sesión con Google
fix(reportes): corregir el total cuando no hay ventas
docs: explicar cómo instalar el proyecto
refactor(usuarios)!: renombrar el campo mail a email
```

En inglés:

```
feat(login): add Google sign-in
```

Un commit, un cambio.
