# Patrones de creación

Quién crea los objetos, para que el resto no dependa de la clase concreta. Antes de usar uno, ver si alcanza con el Creador de GRASP.

**Una fábrica simple** no es un GoF, pero suele alcanzar: una clase con la regla que decide qué crear. Es una Fabricación Pura.

## Factory Method

- **Cómo queda:** la clase base declara la operación que crea, y cada subclase decide qué clase concreta devuelve.
- **GRASP:** Polimorfismo y Creador.
- **Cuesta:** una subclase por cada cosa que se crea.
- **No:** si no hay ya una jerarquía de quienes crean. Alcanza con una fábrica simple.

## Abstract Factory

- **Cómo queda:** una interfaz con una operación por cada producto del juego, y una fábrica concreta por juego.
- **GRASP:** Variaciones Protegidas y Fabricación Pura.
- **Cuesta:** agregar un producto nuevo obliga a tocar todas las fábricas.
- **No:** si se crea una sola cosa, o si los productos se pueden mezclar.

## Builder

- **Cómo queda:** un constructor con una operación por parte, y una final que devuelve el resultado armado y válido.
- **GRASP:** Alta Cohesión y Fabricación Pura.
- **Cuesta:** una clase más por cada cosa que se arma.
- **No:** si tiene pocos datos y son obligatorios. Alcanza con el constructor. Algunos lenguajes traen parámetros con nombre y opcionales.

## Prototype

- **Cómo queda:** una operación `clonar` en la interfaz común, que cada clase resuelve copiándose.
- **GRASP:** Experto en Información: cada objeto sabe copiarse.
- **Cuesta:** copiar bien lo que está adentro, sobre todo si se referencia en círculo.
- **No:** si crear desde cero es simple.

## Singleton

- **Cómo queda:** la clase guarda su única instancia y da el acceso, con un constructor privado.
- **GRASP:** ninguno lo pide. El acceso global sube el acoplamiento y esconde de qué depende cada clase.
- **Cuesta:** más difícil de probar y de cambiar.
- **No:** por comodidad para acceder. Crear uno solo y pasárselo a quien lo necesita da lo mismo sin ese costo.
