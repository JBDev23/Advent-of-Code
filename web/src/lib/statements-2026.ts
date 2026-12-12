import type { PartKey } from "./challenges";

export interface DayStatementData {
  title: string;
  shortDescription: string;
  parts: Partial<Record<PartKey, string>>;
}

export const STATEMENTS_2026: Record<number, DayStatementData> = {
  1: {
    title: "Día 01 — Dusty Shed",
    shortDescription:
      "Identifica los IDs de contenedores más y menos frecuentes para cargar el tren navideño.",
    parts: {
      part1: `Recibimos una lista de identificadores numéricos correspondientes a los distintos contenedores almacenados en el cobertizo.

El objetivo es contar cuántas veces aparece cada ID, identificar los **3 IDs más frecuentes** y devolver el producto de los tres.

- Entrada: una lista de números enteros (uno por línea).
- Salida: multiplicación de los 3 IDs con mayor número de apariciones.`,
      part2: `Con la misma lista de identificadores de la Parte 1, ahora necesitamos localizar las piezas más escasas del inventario.

El objetivo es identificar los **3 IDs menos frecuentes** de la lista y devolver el producto de los tres.

- Entrada: la misma lista de IDs numéricos.
- Salida: multiplicación de los 3 IDs con menor número de apariciones.`,
    },
  },
  2: {
    title: "Día 02 — Fulminating Farmland",
    shortDescription:
      "Calcula y maximiza la distancia recorrida por un robot sobre baldosas de colores (roygbv).",
    parts: {
      part1: `Un robot avanza sobre una pista infinita de baldosas que repite cíclicamente 6 colores: rojo (r), naranja (o), amarillo (y), verde (g), azul (b) y violeta (v), empezando siempre en una baldosa roja (r).

Cada letra de la entrada indica el siguiente color al que debe desplazarse el robot, avanzando siempre hacia delante hasta la siguiente baldosa de ese color (entre 1 y 6 pasos).

- Ejemplo de pista: \`roygbvroygbv...\`
- Si está en \`r\` y la instrucción es \`o\`, avanza 1; si la instrucción es \`r\`, da una vuelta completa y avanza 6.
- Salida: distancia total recorrida al ejecutar toda la secuencia.`,
      part2: `Ahora podemos **reordenar** las letras del programa original para maximizar la distancia total recorrida por el robot.

La estrategia voraz consiste en elegir, en cada paso, la instrucción disponible que obligue al robot a desplazarse más lejos desde su color actual:
- Prioridad máxima: repetir el color actual (distancia 6).
- Si no queda ninguna, elegir el color inmediatamente anterior en el ciclo (distancia 5), y así sucesivamente.
- Salida: distancia total recorrida tras reordenar las instrucciones con esta regla.`,
    },
  },
  3: {
    title: "Día 03 — Foggy Forest",
    shortDescription:
      "Cuenta cuadrados (alineados y rotados) formados por árboles en el mapa del bosque.",
    parts: {
      part1: `Se nos entrega una cuadrícula 2D donde \`#\` representa un árbol y \`.\` terreno vacío.

Debemos contar cuántos **cuadrados alineados con los ejes** (lados horizontales y verticales) pueden formarse eligiendo 4 árboles como sus cuatro vértices.

- Dos cuadrados se consideran distintos si difieren en al menos un vértice.
- Salida: número total de cuadrados alineados con la cuadrícula.`,
      part2: `En esta segunda parte los cuadrados ya no tienen por qué estar alineados con los ejes: **pueden estar rotados** cualquier ángulo sobre la cuadrícula discreta.

Cada par de árboles puede definir un lado (o una diagonal) con un vector \`(dr, dc)\`; rotándolo 90° se comprueba si existen los otros dos vértices dentro del mapa.

- Hay que evitar contar el mismo cuadrado varias veces por sus 4 vértices/orientaciones.
- Salida: número total de cuadrados (tanto alineados como rotados).`,
    },
  },
  4: {
    title: "Día 04 — Perilous Pier",
    shortDescription:
      "Encuentra el patrón periódico más corto para reimprimir códigos de barras dañados.",
    parts: {
      part1: `Cada línea de la entrada es un código de barras formado por 6 posibles colores (\`r\`, \`o\`, \`y\`, \`g\`, \`b\`, \`v\`) y comodines \`?\` en las posiciones dañadas e ilegibles.

Una impresora genera el código repitiendo cíclicamente un patrón base de longitud \`k\` hasta cubrir la longitud total del código (recortando el sobrante al final). Los \`?\` pueden tomar cualquier color.

- Para cada línea, buscamos la **longitud mínima \`k\`** de un patrón periódico compatible con todos los caracteres conocidos.
- Salida: suma de las longitudes mínimas de todos los códigos de la lista.`,
      part2: `Todos los saltos de línea de la entrada eran un error: en realidad se trata de **un único código de barras gigante** resultado de concatenar todas las líneas.

El objetivo sigue siendo el mismo, pero ahora a mucha mayor escala: encontrar el periodo mínimo \`k\` tal que todas las posiciones separadas por múltiplos de \`k\` no tengan colores conocidos contradictorios.

- Salida: longitud mínima del patrón que reproduce el código completo.`,
    },
  },
  5: {
    title: "Día 05 — Rhythmic Factory",
    shortDescription:
      "Explora todos los números alcanzables en un microondas con botones especiales.",
    parts: {
      part1: `Una pantalla empieza mostrando \`0\` y dispone de un conjunto de botones especiales definidos en la entrada:

- \`[A]\`: concatena el dígito o número \`A\` al final (reemplaza \`0\` si el valor actual es \`0\`).
- \`[*A]\`: multiplica el valor actual por \`A\`.
- \`[/A]\`: división entera entre \`A\` (redondeando hacia abajo).
- \`[A->B]\`: sustituye todas las apariciones de \`A\` por \`B\` en la representación decimal.
- \`[oct]\`: convierte el número actual a su representación en base octal y lo interpreta como decimal.
- \`[bksp]\`: borra el último dígito de la derecha (o deja \`0\` si solo hay un dígito).

El objetivo es encontrar todos los valores distintos alcanzables con **como máximo 3 pulsaciones** y devolver su suma.`,
      part2: `Ahora no hay límite en el número de pulsaciones, pero la pantalla tiene un tope de **4 dígitos** (valores hasta \`9999\`). Si pulsar un botón generase un número de más de 4 dígitos, la pulsación se ignora y el valor no cambia.

Mediante una búsqueda en grafo (BFS/DFS) sobre los estados válidos de \`0\` a \`9999\`, debemos descubrir todos los números alcanzables.

- Salida: suma de todos los números distintos que se pueden obtener con cualquier cantidad de pulsaciones.`,
    },
  },
  6: {
    title: "Día 06 — Obscured Airfield",
    shortDescription:
      "Desenreda una malla cuadrada de luces conectadas y orienta sus coordenadas.",
    parts: {
      part1: `Tenemos una malla cuadrada de luces conectadas ortogonalmente (arriba, abajo, izquierda, derecha), descrita mediante una lista de adyacencia no dirigida (\`origen-destino1,destino2,...\`).

El grafo tiene exactamente 4 esquinas (grado 2), bordes (grado 3) e interior (grado 4), y podemos reconstruir la cuadrícula completa a partir de las conexiones.

- Salida: el ID de la luz situada exactamente en el **centro** de la malla.`,
      part2: `Una vez reconstruida la malla, falta orientarla (rotaciones y reflexiones) para que coincida con las coordenadas reales del sistema de iluminación.

Se nos proporcionan las coordenadas exactas de tres luces de referencia (IDs \`1\`, \`2\` y \`3\`), lo que fija de forma única la transformación rígida (orientación + traslación) de toda la cuadrícula.

- Salida: coordenadas \`x,y\` finales de la luz con ID \`2026\`.`,
    },
  },
  7: {
    title: "Día 07 — Lava Flows",
    shortDescription:
      "Resuelve dependencias de coordenadas 2D para localizar SHOVEL y la gran X.",
    parts: {
      part1: `La entrada define un conjunto de ubicaciones 2D identificadas por nombres en mayúsculas mediante tres tipos de reglas:

- \`X is at x,y\`: coordenada absoluta conocida.
- \`Y is dx,dy from X\`: desplazamiento relativo respecto a otra ubicación.
- \`Z is between X and Y\`: punto medio exacto entre \`X\` e \`Y\`.

Resolviendo recursivamente las dependencias (con memoización y aritmética exacta si hay fracciones intermedias), debemos calcular las coordenadas de la ubicación llamada \`SHOVEL\`.`,
      part2: `Usando el mismo archivo de instrucciones, ahora necesitamos encontrar la ubicación donde está enterrado el barril: una marca llamada \`X\`.

A diferencia de la Parte 1, algunas dependencias pueden formar relaciones indirectas o ecuaciones que requieren resolver incógnitas a partir de las restricciones dadas.

- Salida: coordenadas \`x,y\` de la ubicación \`X\`.`,
    },
  },
  8: {
    title: "Día 08 — Word Pass",
    shortDescription:
      "Extiende una cadena semilla paso a paso y calcula la contraseña a desplazamientos enormes.",
    parts: {
      part1: `A partir de una cadena semilla (\`Seed\`), construimos una cadena cada vez más larga siguiendo pasos numerados \`N = 1, 2, 3, ...\`:

- En el paso \`N\`, se toman \`N\` caracteres empezando desde la posición \`N\` (1-indexada), se invierten y se añaden al final de la cadena.
- Se repite el proceso hasta cubrir el rango definido por \`Password start\` y \`Password length\`.

Salida: la subcadena de longitud \`Password length\` que empieza en \`Password start\`.`,
      part2: `El protocolo de seguridad cambia y hay que sumar \`100.000.000.000.000\` (10¹⁴) al valor de \`Password start\`.

Construir la cadena completa en memoria es inviable: hay que **mapear cada índice hacia atrás** a través de los pasos de expansión (invirtiendo la posición cuando cae en el bloque copiado en el paso \`N\`) hasta llegar a la semilla inicial.

- Salida: la nueva contraseña de longitud \`Password length\` en esa posición.`,
    },
  },
  9: {
    title: "Día 09 — Peaceful Parlor",
    shortDescription:
      "Deduce las pistas dañadas de una placa PCB hasta completar un circuito cerrado único.",
    parts: {
      part1: `Se nos da una cuadrícula que representa una placa PCB con obstáculos (\`#\`), pistas dañadas (\`.\`) y pistas intactas (\`|\`, \`-\`, \`F\`, \`7\`, \`L\`, \`J\`).

Cada casilla que no es obstáculo debe conectar exactamente en **2 direcciones** con sus vecinas (sin cruces ni extremos sueltos). Propagando estas restricciones localmente podemos deducir de forma inequívoca varias pistas dañadas.

Cada pieza tiene un tiempo base de impresión (\`|\`: 2, \`-\`: 3, \`F\`: 5, \`7\`: 7, \`L\`: 11, \`J\`: 13) que se multiplica por su factor de posición: \`1 + fila + 1000 * columna\`.

- Salida: suma de los tiempos de impresión de todas las pistas conocidas y deducibles.`,
      part2: `Para que la placa funcione, todas las pistas del tablero deben formar **un único circuito cerrado** (un solo ciclo hamiltoniano sobre las casillas transitables, sin subciclos aislados).

Combinando la propagación de restricciones con búsqueda/backtracking (evitando cerrar bucles prematuros), se determina la forma exacta de todas las casillas \`.\` restantes.

- Salida: tiempo total de impresión de la placa completamente reparada.`,
    },
  },
  10: {
    title: "Día 10 — Icy Expanse",
    shortDescription:
      "Navega grupos de robots por regiones laberínticas de cristales hasta sus refugios.",
    parts: {
      part1: `La entrada contiene varias regiones aisladas separadas por líneas en blanco, formadas por caminos (\`.\`), cristales (\`#\`), robots (\`@\`) y refugios (\`S\`).

En cada región, podemos enviar instrucciones individuales (arriba, abajo, izquierda o derecha) a cualquier robot para llevarlos a todos a un refugio distinto, sin pisar cristales (\`#\`) ni compartir casilla con otro robot.

- Para cada región se calcula el **número mínimo de instrucciones** necesario para poner a salvo a todos sus robots.
- Salida: el producto de los mínimos obtenidos en todas las regiones.`,
      part2: `Ahora entramos en **modo broadcast**: ya no se puede enviar una instrucción a un único robot, sino que cada instrucción (\`U\`, \`D\`, \`L\`, \`R\`) se transmite a **todos los robots de la región a la vez**.

- Cada robot se mueve en esa dirección si no hay un cristal (\`#\`); si hay un cristal delante, se queda quieto.
- Incluso si un robot ya está en un refugio \`S\`, seguirá obedeciendo las instrucciones globales (pudiendo salir del refugio si la dirección está libre).
- El algoritmo calcula primero la distancia \`dist_a_S\` desde los refugios mediante BFS multi-origen y luego ejecuta **A\*** sobre el estado conjunto de todos los robots usando como heurística \`h = max(dist_a_S)\`.
- Salida: producto del número mínimo de instrucciones broadcast necesario en cada región.`,
    },
  },
  11: {
    title: "Día 11 — Sprawling Warehouse",
    shortDescription:
      "Simula un ensamblador condicional sobre un único registro acumulador para localizar el ejemplar oficial de π.",
    parts: {
      part1: `El ordenador de logística del almacén solo dispone de un único registro llamado acumulador (\`acc\`) y ejecuta un lenguaje ensamblador de arriba abajo con solo dos instrucciones:

- \`acc = acc + X\`: suma \`X\` al valor actual de \`acc\`.
- \`acc = X - acc\`: resta el valor actual de \`acc\` a \`X\` y guarda el resultado en \`acc\`.

Cualquier instrucción puede incluir una condición opcional al final (\`if acc < Y\` o \`if acc > Y\`). Si la condición no se cumple, la instrucción se omite y \`acc\` permanece igual.

- Entrada: secuencia de instrucciones del software de logística, inicializando \`acc = 2026\` (número de artículo de la copia oficial de π).
- Salida: el ID de ubicación final que queda en \`acc\` tras ejecutar todo el programa.`,
      part2: `Al llegar a la ubicación calculada descubrimos en el manual que el software funciona al revés: recibe un **ID de ubicación** (entero, incluso negativo) y devuelve el **número de artículo** guardado allí.

Para no perder ninguna parte de la copia oficial de π, necesitamos encontrar **todos los IDs de ubicación** que al ejecutar el programa producen \`acc = 2026\` al final.

- El algoritmo recorre las instrucciones **en sentido inverso** (de abajo hacia arriba) manteniendo el conjunto de **intervalos válidos** \`[start, end]\`, empezando en \`[(2026, 2026)]\`.
- En cada instrucción condicional, cada intervalo se bifurca en dos ramas posibles (la parte que habría entrado en la condición tras invertir la operación y la parte que la habría omitido) y al final del paso se fusionan los intervalos solapados o contiguos (\`merge_intervals\`).
- Salida: cantidad total de IDs de ubicación válidos (\`sum(end - start + 1)\`).`,
    },
  },
  12: {
    title: "Día 12 — Unfathomable Workshop",
    shortDescription:
      "Encuentra el camino más corto de oeste a este a través de un taller fractal expandido recursivamente 8 veces.",
    parts: {
      part1: `El esquema del taller describe distintos tipos de salas (con nombre de un carácter, sensible a mayúsculas). Cada sala tiene dos diagramas cuadrados: su **plantilla recursiva** (nombres de salas que la rellenan) y su **forma mundana** (muros \`#\` y espacios \`.\`, con una única apertura en cada uno de los cuatro muros exteriores \`N\`, \`S\`, \`E\`, \`W\`).

El taller completo parte de una única instancia de la sala \`T\`, se expande recursivamente **8 veces** (sustituyendo cada nombre de sala por su plantilla recursiva) y finalmente despliega todas las salas resultantes en modo mundano. En el mapa completo esto genera un laberinto gigantesco donde la fuerza bruta es imposible.

- El algoritmo real (\`part1\`) resuelve el problema mediante **compresión jerárquica de grafos de puertas (bottom-up)**:
  1. **Nivel 0 (salas mundanas)**: ejecuta un **BFS** desde cada una de las 4 puertas (\`N\`, \`S\`, \`E\`, \`W\`) de cada sala para calcular la matriz de distancias mínimas entre sus puertas internas.
  2. **Niveles 1..9 (expansión jerárquica)**: en cada iteración, sustituye cada celda de la plantilla recursiva por el grafo ya comprimido del nivel anterior, conecta puertas adyacentes entre subsalas vecinas (coste \`+1\`) y ejecuta **Dijkstra** desde cada puerta del borde exterior (\`state_to_outer\`) para obtener las nuevas distancias exactas entre puertas exteriores.
- Salida: menor coste desde cualquier puerta del borde izquierdo (\`W\`) hasta cualquier puerta del borde derecho (\`E\`) de la sala \`T\` tras completar las 9 etapas.`,
      part2: `Al recorrer las salas del interminable taller pasamos junto a elfos que se están quedando sin suministros para los regalos de Navidad: **trueno**, **petricor**, **neutrinos**, **humo mágico**, **polvo de hadas**, **incertidumbre cuántica**, **parábolas**, **π** y **cristales del tiempo**.

Al llegar por fin al departamento de recepción descubrimos que de lo único que van sobrados es de **magia navideña**: solo queda entregar todos los suministros recolectados a lo largo de los 12 días para que los elfos terminen los regalos a tiempo.

- ¡Ambas partes completadas (**24 ★**)! No hay ningún algoritmo adicional que programar: toca disfrutar del cierre navideño de **Advent of Code 2026**.`,
    },
  },
};
