---
name: patrones-gof
description: Reconoce cuándo un problema de diseño encaja en un patrón GoF, elige cuál, evalúa si conviene combinarlo con otro y lo justifica con el principio GRASP que cumple. Usar siempre que se pregunte qué patrón de diseño conviene, se nombre uno (Strategy, State, Observer, Adapter, Factory Method, Decorator u otro), se pida explicarlos, compararlos o combinarlos, o haya varias formas de hacer lo mismo, comportamiento según el estado, sistemas externos, grupos tratados como elementos, avisos a varios interesados o deshacer. No dibuja diagramas.
---

# Patrones GoF

Cuando se identifica un problema común, se aplica el patrón que le corresponde. Casi todos hacen lo mismo: separan **lo que tiene que poder cambiar** de lo que queda fijo. Si nada va a cambiar, no hace falta ninguno, y agregarlo sólo suma clases.

## Recursos

| Archivo | Cuándo usarlo |
| --- | --- |
| `references/creacion.md` | Leerlo si el candidato es de creación |
| `references/estructura.md` | Leerlo si el candidato es de estructura |
| `references/comportamiento.md` | Leerlo si el candidato es de comportamiento |

## Pasos

1. **Decir el problema** en una frase, sin nombrar patrones. Si no se puede, no hay nada que resolver con uno.
2. **Preguntar qué tiene que poder cambiar** sin tocar el resto, y buscarlo en la tabla.
3. **Leer el candidato** en su archivo y comprobar que no caiga en su "No". Si hay otro parecido, compararlos.
4. **Evaluar si conviene combinarlo.**
5. **Aplicarlo:** qué clase del problema cumple cada papel, con los nombres del problema y no los del patrón.
6. **Ajustarlo al lenguaje**, si se conoce.
7. **Justificarlo con GRASP:** qué principio cumple, qué mejora y qué cuesta.

Si hay duda entre usarlo o no, no usarlo y mencionarlo como alternativa.

## Qué tiene que poder cambiar

| Tiene que poder cambiar | Señal en el problema | Patrón |
| --- | --- | --- |
| **Comportamiento** | | |
| La forma de calcular o decidir algo | Varias políticas para lo mismo, que se eligen o se suman | Strategy |
| Lo que hace un objeto según en qué estado está | La misma pregunta por el estado, repetida en varias operaciones | State |
| Quiénes se enteran de un cambio | Varios interesados, que quien cambia no debería conocer | Observer |
| Algunos pasos de un proceso fijo | Varias clases hacen lo mismo salvo una parte | Template Method |
| Cuándo y quién ejecuta un pedido | Deshacer, encolar, programar o registrar acciones | Command |
| Quién resuelve un pedido | Aprobaciones por nivel, controles uno tras otro | Chain of Responsibility |
| Cómo se coordinan varios objetos | Todos se conocen con todos | Mediator |
| Las operaciones sobre un conjunto de clases estable | Se agregan reportes o exportaciones, y las clases casi no cambian | Visitor |
| El estado al que se puede volver | Guardar un momento y restaurarlo, sin exponer el interior | Memento |
| Cómo se recorre una colección | Varios recorridos, sin mostrar cómo está guardada | Iterator |
| Las reglas de un lenguaje chico | Fórmulas o filtros que escribe el usuario | Interpreter |
| **Estructura** | | |
| El proveedor de un servicio externo | Un sistema de un tercero, con su propia interfaz | Adapter |
| Cuántos elementos hay adentro | Un grupo se usa igual que un elemento | Composite |
| Qué agregados tiene un objeto | Extras opcionales que se combinan | Decorator |
| Lo que hay detrás de una entrada simple | Un subsistema complejo, usado desde muchos lados | Facade |
| Cómo se accede a un objeto | Permisos, carga demorada o acceso remoto, sin que se note | Proxy |
| Dos cosas a la vez, cada una por su lado | Una subclase por cada combinación | Bridge |
| Cuánta memoria ocupan muchos objetos iguales | Miles de objetos que repiten datos | Flyweight |
| **Creación** | | |
| Qué clase concreta se crea | Quien la usa no debería saber cuál es | Factory Method |
| La familia completa que se crea | Varias cosas que tienen que ser del mismo juego | Abstract Factory |
| Cómo se arma algo complejo | Muchas partes opcionales, por pasos | Builder |
| El modelo del que se parte | Copiar uno ya configurado es más simple que crearlo | Prototype |
| Nada: tiene que haber uno solo | Una única instancia, por una razón del problema | Singleton |

**Si cambia sólo un valor**, como un precio o un porcentaje, no es un patrón: es un dato.

## Los que se confunden

| Entre | Cómo distinguirlos |
| --- | --- |
| Strategy y State | En Strategy elige quien lo usa, y las opciones no se conocen. En State el cambio lo provoca lo que va pasando, y un estado lleva a otro |
| Strategy y Template Method | Strategy cambia el cálculo entero, con otro objeto y en cualquier momento. Template Method cambia pasos, con herencia, y queda fijo |
| Adapter y Facade | Adapter hace entrar algo en una interfaz que ya se necesita. Facade inventa una más simple |
| Decorator y Proxy | Decorator agrega algo. Proxy controla el acceso, sin agregar |
| Composite y Decorator | Composite reúne muchos. Decorator envuelve a uno solo |
| Observer y Mediator | Observer avisa a quien quiera escuchar. Mediator coordina a un grupo conocido |
| Factory Method y Abstract Factory | Una sola cosa, o un juego de cosas que van juntas |

## Combinar patrones

Es habitual: un patrón resuelve un problema y deja a la vista otro.

| Situación | Combinación |
| --- | --- |
| Políticas que se aplican juntas, como descuentos acumulables | Strategy, cada política; Composite, tratarlas como una |
| Varios proveedores, y se elige cuál | Adapter, la interfaz común; una fábrica, crear el que corresponde |
| La forma de calcular se elige con una regla | Strategy; una fábrica tiene la regla |
| Avisar cuando algo cambia de estado | State, el comportamiento; Observer, el aviso |
| Un subsistema externo y complejo | Facade lo simplifica; Adapter lo aísla |
| Deshacer varios pasos | Command, cada acción; Memento, cómo estaba antes |
| Recorrer u operar sobre un árbol | Composite, el árbol; Iterator o Visitor, el recorrido o la operación |

- **Cada uno resuelve un problema distinto.** Si al sacar uno no se pierde nada, sobra.
- **Sumarlos de a uno**, empezando por el problema principal.
- Una misma clase puede cumplir un papel en más de uno. Decirlo al entregar.

## Según el lenguaje

El problema y la justificación no cambian; a veces cambia cuánto hay que escribir. Sin lenguaje definido, la forma con clases.

- **Funciones que se pasan como valor** (lambdas en Java, `Func` en C#, funciones en TypeScript y Python): una Strategy de una sola operación y sin datos propios, o un Command sin deshacer, pueden ser una función.
- **Mecanismos que ya trae el lenguaje:** los eventos de C# resuelven Observer, y el `for` sobre colecciones, Iterator.
- **Enumeraciones con comportamiento**, como en Java: alcanzan para un State simple.

## Entregar

Corto, con el resumen primero:

1. Qué patrón conviene, o que no hace falta ninguno, y qué problema resuelve. Si es una combinación, qué resuelve cada uno.
2. Qué clase del problema cumple cada papel.
3. Qué principio GRASP lo justifica, y qué cuesta.
4. La alternativa más parecida, y por qué no.
