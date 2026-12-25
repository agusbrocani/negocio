---
name: patrones-grasp
description: Guía general de buen diseño con los patrones GRASP. Decide y justifica responsabilidades, relaciones entre clases, herencia, y si usar interfaz o clase abstracta, también según el lenguaje. Usar siempre que haya que diseñar o modelar un sistema en clases, o ante cualquier duda de diseño, también antes de dibujar un diagrama de clases, resolver un parcial o ejercicio de diseño, decidir qué clase se ocupa de algo, explicar un patrón GRASP, o revisar si un diseño o un código está bien repartido, aunque no se nombre GRASP. No dibuja diagramas.
---

# Patrones GRASP

Es la guía general del diseño: toda decisión se justifica con GRASP, y ante una duda (de responsabilidades, relaciones o jerarquías) se resuelve con estos principios.

## Recursos

| Archivo | Cuándo usarlo |
| --- | --- |
| `references/segun-el-lenguaje.md` | Leerlo sólo si se sabe en qué lenguaje se va a desarrollar |

## Pasos

1. **Leer el enunciado o el código completo.** Anotar conceptos (clases), reglas (responsabilidades) y lo que no aclara (supuestos).
2. **Listar las responsabilidades:** qué hay que saber, qué hay que hacer y qué eventos llegan de afuera. Si hay casos de uso, cada uno es un evento.
3. **Asignar cada una con GRASP**, con la tabla de abajo.
4. **Definir las relaciones** entre las clases, y dónde va una interfaz o una clase abstracta.
5. **Ajustar al lenguaje**, si se conoce. Si no, dejar el diseño neutro, sin preguntar.
6. **Revisar** con la lista de Revisión. Si algo falla, volver al paso 3.
7. **Entregar.**

## Los patrones

| Pregunta | Patrón | Dónde va |
| --- | --- | --- |
| ¿Quién recibe el evento del sistema? | Controlador | `Controlador...`, uno por grupo de casos de uso. Coordina y delega; no valida ni calcula |
| ¿Quién tiene los datos para resolverlo? | Experto en Información | Esa clase del dominio |
| ¿Quién contiene, registra o tiene los datos para inicializarlo? | Creador | Ese lo crea. Suele ser el todo de una composición |
| ¿Cambia el comportamiento según el tipo? | Polimorfismo | Operación redefinida en las subclases, sin preguntar por el tipo |
| ¿Experto le bajaría la cohesión al dominio? | Fabricación Pura | Clase inventada, por ejemplo un servicio de notificaciones |
| ¿Dos partes no deberían conocerse? | Indirección | Un intermediario entre ellas |
| ¿Hay algo externo o que puede variar? | Variaciones Protegidas | Una interfaz estable por delante. Si es un sistema externo, un `Adaptador` con su nombre la implementa |

**Bajo Acoplamiento** y **Alta Cohesión** no asignan: sirven para elegir entre alternativas. Los de las últimas filas, sólo si el problema los pide.

- **Cambia un valor o cambia el comportamiento.** Si entre tipos cambia sólo un valor, como el precio por hora, es un dato, y se modifica sin tocar el código. Las subclases son para comportamiento o relaciones distintas.
- **Controlador saturado:** si recibe demasiados eventos, dividirlo. Si hace el trabajo mientras las demás clases sólo guardan datos, llevar cada regla a la clase que tiene esos datos.
- **Sin gestores**, salvo que se pidan: Larman no los usa. Si se piden, son Fabricaciones Puras que coordinan, y las reglas siguen en los expertos.
- **Un actor es una clase sólo si el sistema guarda datos de él.** Un Administrador que se da de alta lo es; el Reloj, no.
- **Un patrón GoF no reemplaza a GRASP:** si el diseño usa uno, también se justifica con estos principios.
- **Un servicio interno**, como un aviso dentro de la aplicación, no necesita interfaz ni adaptador.

## Relaciones

| Situación | Relación | Por qué |
| --- | --- | --- |
| Una clase necesita recordar a otra para cumplir lo suyo | Asociación | Sin eso no podría ser experta |
| La usa sólo durante una operación | Dependencia, por parámetro | Bajo Acoplamiento |
| La parte no existe sin el todo | Composición. El todo la crea | Creador |
| La parte existe por su cuenta | Agregación | El todo la agrupa, no la crea |
| Un dato es del vínculo y no de una de las dos, como la fecha de una inscripción | Una clase propia entre ambas | Experto: nadie más podría tenerlo |
| Cada caso de la subclase es también un caso de la base, siempre y en todo lo que la base promete | Herencia | Polimorfismo |
| Es de un tipo ahora, pero puede cambiar, como el puesto de una persona | Asociación con una clase para eso | Un objeto no cambia de clase |
| Sólo se quiere reutilizar código | Delegar en otra clase, no heredar | Bajo Acoplamiento: heredar ata a todo lo de la base |

- **"Es un" engaña:** "Ana es una persona" y "Persona es una especie" suenan igual, pero la segunda no es herencia. Comprobarlo con la frase de la tabla.
- **En un solo sentido** por defecto: conoce quien necesita preguntar. En los dos, sólo si ambos lo necesitan.
- **Si dos clases se conocen mutuamente** y eso complica los cambios, poner una Indirección.
- **Ante la duda** entre composición, agregación y asociación, asociación.

## Interfaz o clase abstracta

| Situación | Usar |
| --- | --- |
| Importa qué se puede pedir, no cómo se hace. O lo cumplen clases que no tienen nada más en común | Interfaz |
| Es el límite con algo externo | Interfaz |
| Hay atributos o código comunes, y las subclases son un tipo de la base | Clase abstracta |
| Se dan las dos cosas | Interfaz hacia afuera, y una clase abstracta que la implementa con lo común |
| Hay una sola implementación y nada indica que vaya a variar | Ninguna: una clase concreta |

La interfaz aplica Variaciones Protegidas y acopla menos. La clase abstracta aplica Polimorfismo y evita repetir. Si alcanza con cualquiera, interfaz. En los dos casos, quien la usa depende del tipo general y no de la clase concreta.

## Revisión

- [ ] Cada regla del enunciado está en alguna clase
- [ ] Cada método se puede cumplir con lo que la clase tiene o alcanza por sus relaciones
- [ ] Ninguna clase hace todo. Si hace falta más de unas pocas frases para decir qué hace, probablemente sean dos
- [ ] Ninguna está vacía: tiene datos propios o comportamiento
- [ ] Cada subclase sirve en cualquier lugar donde se espera la base

## Entregar

Corto, con el resumen primero:

1. La idea central, en pocas frases.
2. Tabla de responsabilidad, clase, patrón y motivo.
3. Dónde chocan dos patrones y qué se priorizó, si pasa. También las decisiones de relación, interfaz o clase abstracta que no sean obvias.
4. Supuestos sobre lo que el enunciado no aclara.

Si el pedido es una consulta o una revisión, responder sólo eso, con el mismo criterio de justificación.
