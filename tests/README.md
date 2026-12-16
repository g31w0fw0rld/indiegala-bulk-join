# Arnés de regresión

Arranca **el userscript de verdad** dentro de jsdom, sobre un DOM de `/giveaways`, y comprueba
lo que dejó hecho: **qué peticiones salieron**, en qué orden quedaron los giveaways del
listado, qué botones aparecieron y qué dice la línea de estado del widget. Se miran efectos
observables, los que ve el usuario, no funciones internas: así un refactor no rompe los tests
y un cambio de comportamiento sí.

No hay framework. Cada fichero se ejecuta solo y acaba en `TODO OK` o `FALLOS: …`.

## Correr

```sh
cd tests
npm install          # solo jsdom
node test-cargar-paginas.js
node test-cargar-paginas-guardas.js
node test-cargar-paginas-fallos.js
node test-cargar-paginas-paginacion.js
node test-aviso-ruleta.js
node test-tooltip-doble.js
node test-cola-desde-ficha.js
node test-cola-no-disponible.js
node test-cola-caja-de-error.js
node test-portada-sin-imagen.js
node test-boletos-comprados.js
node test-ocultar-participados.js
node test-ocultar-juego.js
node test-aviso-ocultar-y-ir-a-cola.js
node test-observador-en-reposo.js
node test-resultado-tras-recarga.js
node test-tope-por-giveaway.js
node test-cola-disparador-del-listado.js
node test-cola-entre-pestanas.js
```

## Control negativo

Una prueba que pasa igual con el código viejo no mide lo que dice. `IG_SCRIPT` apunta el arnés
a otra copia del script:

```sh
git show HEAD:indiegala-bulk-join.user.js > /tmp/anterior.user.js
IG_SCRIPT=/tmp/anterior.user.js node test-cargar-paginas.js
```

Contra el 1.9.0 (antes de «cargar todas las páginas») cae todo lo que describe la función
nueva y **pasan** los casos que describen lo que no cambia —la casilla apagada, el listado de
una sola página, la búsqueda delante—, que es exactamente lo que tienen que hacer.

## Qué cubre cada uno

| Test | Qué vigila |
|---|---|
| `test-cargar-paginas.js` | El caso central: una sola petición por página, sin duplicados, y el listado en el orden correcto. Incluye **entrar por la página 3**, donde la 1 y la 2 tienen que quedar por encima y no al final. Comprueba también que la petición lleva la sesión y la cabecera de XHR, que las imágenes traídas se revelan (con el `asyncImgLoader` del sitio y sin él) y que los ＋ / ⚠×N / ✕ salen en las filas traídas igual que en las nativas. |
| `test-cargar-paginas-guardas.js` | Los casos en los que **no** se pide nada: ruleta por girar, cola en curso, resultados de búsqueda delante, casilla apagada. Y la pareja positivo/negativo de la página guardada: con la casilla puesta no se reaplica, con la casilla quitada sí. |
| `test-cargar-paginas-fallos.js` | Que un fallo **pare y se diga**: HTTP 500 en la primera y en la segunda petición, el servidor sirviendo una página distinta de la pedida, y un `status` que no es `ok`. En los cuatro, sin filas repetidas y con el aviso a la vista. |
| `test-aviso-ruleta.js` | Que el aviso de «hay ruleta por girar» llegue por sus **tres** canales: la marca 🎡 al principio del `<title>`, el toast que no se va solo y el **`alert()`** — y que la marca **ya esté puesta cuando el diálogo aparece**, porque `alert()` congela el hilo y lo que no esté pintado antes no se ve hasta cerrarlo. El arnés fotografía el título en ese instante: es la única forma de distinguir «se puso antes» de «se puso después», que dejan el mismo título final. Incluye el control negativo —sin ruleta, título intacto, ningún toast y ningún diálogo— y el caso en el que **el sitio reescribe el título** por su cuenta, donde la marca tiene que volver encima del título nuevo. Y la **cuenta atrás de la ruleta** en el widget: que cuente cuando no la hay —con su forma, `3h 12m (18:00)`, no una plantilla con los `{v}` sin sustituir— y que pase a «disponible ahora» cuando sí. Y que **no se lance una notificación del sistema**: se probó en 1.10.5 —es lo único que se salta el autoplay, porque lo lanza el gestor y no la página— y se descartó, así que esto es lo que impide que vuelva, igual que el caso de `alert()`. El beep no se prueba: jsdom no reproduce nada, así que afirmar algo de él mediría el arnés. |
| `test-tooltip-doble.js` | Que el tooltip propio y el del navegador **no salgan a la vez**. Apunta a un control del widget, comprueba que la caja propia sale y que el `title` se guardó, y entonces **fuerza un repintado** para ver si alguien se lo devuelve — que es el fallo: cualquier `el.title = …` a pelo sobre un nodo que sobrevive al repintado deja los dos avisos encima. Cubre los dos controles que se repintan sin recrearse: la cuenta atrás de la ruleta y el botón de minimizar. Ya pasó dos veces (la cifra de saldo primero, la línea de la ruleta después), y por eso existe este test. |
| `test-cola-desde-ficha.js` | Que un item con `fnName: 'joinGiveawayCard'` —los que dejaba la ficha, y que siguen vivos en las **colas ya guardadas** aunque desde 1.10.7 la ficha ya no encole— funcione al ejecutar la cola en el listado. Mira los argumentos con los que sale el join: que el **token se refresque** del trigger vivo del listado en vez de viajar el de la ficha (que caduca: lleva dentro la marca de tiempo del render), que se invoque la función que existe en esa página, y que el ancla sea la de verdad y no una falsa. El segundo caso es el fallo silencioso: con un `.card-join` de **otro** giveaway en pantalla, el join no puede irse a ése. Control positivo incluido: un item encolado en el propio listado no cambia. |
| `test-cola-no-disponible.js` | Que un join rechazado con **`code: 'e260'`** —sorteo que ya no está disponible— **no pare la corrida**: el item sale de la cola, su tarjeta va a la categoría «no disponibles» y el siguiente se compra. Se prueba con dos `status` distintos porque lo que decide es el código, y el sitio no publica cuál lo acompaña. La categoría es aparte a propósito: nada al almacén de ocultos, sin «Mostrar ocultos» ni «Limpiar», y el widget la cuenta. El **control**: un error desconocido con otro código sigue parando, con los dos items en la cola. |
| `test-cola-caja-de-error.js` | Que la caja de error de **otra** tarjeta no pare la cola. `isErrorVisible` subía 8 padres desde el trigger y eso llega al contenedor del listado entero; como el sitio deja la caja de un join fallido a la vista ~5,8 s —más que la pausa entre joins—, cualquier error que la cola salta sin pararse (`duplicate`, `not_available`…) la paraba en el item **siguiente**. El arnés deja la caja visible con `errorVisibleEn` y le finge el ancho, porque jsdom no hace layout. El **control**: con el error en la **propia** tarjeta sí tiene que parar, que es para lo que existe la comprobación. |
| `test-portada-sin-imagen.js` | Que el hueco de una tarjeta **sin portada se pueda pulsar**. Indiegala pide la cabecera con su sufijo `_ig`, que en el CDN de Steam no existe (404 en los siete appids probados), y su CSS deja el ancla de la `<figure>` en `height:auto` — con la imagen rota mide 0 px y el clic no llega a ningún lado. Se comprueba que la figura se marca, que el enlace recupera el alto y sigue apuntando al detalle, y que el `<img>` roto se esconde **con `!important`** (o Chrome pinta su texto alternativo encima del placeholder; pasó, y una regla normal no le gana al `style.display` en línea del sitio). Y se comprueba lo que el script **no** hace: la URL de la imagen no se toca. Eso no es un detalle — llegó a reescribirse para rescatar portadas y se quitó a propósito el 2026-08-31, así que ese caso es lo que impide que vuelva sin querer. Con la red de seguridad (un `load` desmarca la figura), diez vueltas por la idempotencia reponiendo el `src` a la manera del sitio, y el control de que una portada que carga bien no se marca. El alto de verdad no se mide: jsdom no hace layout, así que lo que se afirma es que las reglas están en la hoja. |
| `test-boletos-comprados.js` | Que el modal de encolar diga **cuántos boletos ya tienes** de ese giveaway. El listado no publica el dato —su «sold» es el total de todo el mundo—, así que se lee de la ficha, y el test fija el coste: **una** petición, a la URL del href del título (con su slug, que no se adivina), con la sesión, y **cero** al cargar el listado. Los dos casos que valen igual: con boletos sale el número, sin ellos sale el **0** —que es una respuesta, no silencio—. Y los dos en los que hay que callar: la ficha sin `.card-join-info` y la petición que falla; ahí la línea **no** aparece, porque inventarse un cero sería decirle «no tienes ninguno» a quien tiene cuatro, que es justo lo que este dato viene a evitar. Ese es también el caso que fija por qué se descartó contar los joins del propio script, que no habría costado ninguna petición. |
| `test-cargar-paginas-paginacion.js` | Que la barra de paginación se pliegue **solo cuando no falta ninguna página**, y que la celda del total («132 items») se quede siempre. Los cuatro casos que NO deben plegarla —casilla apagada, parada por un fallo, parada por la ruleta, listado de una sola página— pesan más que el que sí: plegarla al pararse a medias quitaría la única salida justo cuando hace falta. Tarda el doble que los demás porque cada caso corre dos veces, una para saber cuántas celdas pinta el fixture. |
| `test-ocultar-participados.js` | Que **«Ocultar ya participados»** oculte los Single Ticket participados y **nunca un Extra Odds**. El toggle decide por la ausencia del botón de compra, y eso solo quiere decir «aquí ya no hay nada que hacer» en un Single Ticket: un Extra Odds admite más boletos, y antes desaparecía a veces cuando su tarjeta se quedaba colgada en `wait`. Comprueba las tres vías por las que un Single sí se oculta —DOM cargado, gid recordado y `wait` colgado—, que se ocultan exactamente esos tres, que el Extra visible conserva su ⚠×N y cada tarjeta su ✕, y que con el toggle apagado no se oculta nada. jsdom no hace layout: se mira la clase `.ig-entered-hidden`, no que la celda se vea. |
| `test-ocultar-juego.js` | El **🚫** de una tarjeta ocultada con ✕: que oculte los **otros** giveaways del mismo juego —en la página y los que llegan con «Cargar todas las páginas»— y ninguno de otro; que la clave salga del appid de la portada, **también con el sufijo `_ig`** de producción, y del título normalizado cuando no hay portada de Steam. Que el 🚫 salga **solo** en un giveaway ya oculto, en la esquina del ＋ / ⚠×N, y que la hoja aparte esos dos controles. El caso que más importa es el del **↺** de una tarjeta oculta por su juego: tiene que quitar la **regla**, no ocultar el gid —que es lo que hacía el ✕ viejo, y lo que el control negativo enseña—, y dejar ocultos los que se ocultaron uno a uno. Y que con la página en reposo **sus** botones no muten: el resto del script tiene ese bucle desde antes y el test lo deja fuera a propósito. |
| `test-aviso-ocultar-y-ir-a-cola.js` | Dos atajos. El **aviso tras el ✕**: que salga al ocultar y **no** al deshacer con ↺, que cuente los demás del mismo juego **sin** el carrusel —que repite giveaways—, que su botón haga lo mismo que el 🚫 (regla por appid, mismo toast) y que un clic fuera o Esc lo cierren **dejando el ✕ hecho**, mientras que un clic dentro no. Y el **clic en una fila de la cola**: scroll, foco y destello en **esa** tarjeta, los ▲▼ de la fila sin llevar a ningún sitio, y un aviso en vez de nada cuando la tarjeta no está o está oculta. jsdom no implementa `scrollIntoView`: el arnés lo registra por gid. |
| `test-observador-en-reposo.js` | Que con la página **quieta** el script no mute nada. `injectAll()` corre en cada pasada del observador, y una escritura con el mismo valor —`textContent =`, `className =`, `classList.remove()` de una clase que no estaba— sigue siendo una mutación que despierta a la siguiente: hasta 1.11.1 eran unas 40 por segundo en reposo, con el script recorriendo todas las tarjetas cuatro veces por segundo sin que nada se viera. Nueve escenarios, cada uno enciende una parte del repintado (＋ y ⚠×N, ocultos con 🚫, juego oculto, participados, cola con disponible y con faltante, ruleta, saldo al tope, todas las páginas), y un **control positivo** —una mutación provocada que la sonda tiene que ver— para que un observador mal enganchado no dé cero en todo. Si falla, dice qué nodo se movió y cuántas veces. |
| `test-resultado-tras-recarga.js` | Que el **recuadro de resultado** de la cola no frene la recarga y vuelva tras ella **solo si a la cola le queda algo pendiente**: una parada con Continuar o boletos esperando saldo. Una cola acabada sin nada pendiente no guarda su resultado, y uno guardado cuya cola se vació después se olvida al recargar. Y Cerrar lo olvida. |
| `test-tope-por-giveaway.js` | Que el tope de 50 boletos de Extra Odds sea **por giveaway** y no por tanda. `addToQueue` suma al item que ya estuviera, así que el modal ofrece el tope **menos lo pendiente** (count − done) y, si no queda nada, ni se abre: sale un aviso. Con 45 pendientes el campo deja 5 y la fila «Max per giveaway» sigue diciendo 50, que es el tope y no lo que queda. Los controles: otro giveaway en la cola no resta, y sin cola se ofrecen los 50 de siempre. |
| `test-cola-disparador-del-listado.js` | Que el join de la cola salga de la tarjeta del **listado** y no de su copia del carrusel, que va antes en el HTML y repite giveaways con el mismo onclick (el gid y el token no los distinguen: el arnés apunta la **zona** del elemento con que se invocó). Orden de búsqueda: listado, ficha (`.card-join`), documento. Los respaldos también se prueban: una ficha gana al carrusel, y un giveaway que **solo** está en el carrusel se sigue encontrando ahí. |
| `test-cola-entre-pestanas.js` | Que la cola sea **una para todas las pestañas**. Dos ventanas de jsdom con el script de verdad comparten el almacén del gestor y un `localStorage` que, como el del navegador, avisa con `storage` a las **otras** pestañas y en otra tarea. Lo encolado en una aparece en el panel de la otra sin recargar y no se pierde al tocar la cola desde ella, y lo que una quita a mitad de corrida la otra no lo compra. Los dos últimos casos son la otra cara: una cola **vieja** escrita a mitad de corrida (otra pestaña con la versión anterior abierta) no le baja el `done` a la corrida ni le hace repescar un item ya terminado —que se queda en la cola, sin borrar, para la siguiente—. Esos dos pasan también con el código viejo, que no relee; su control negativo es una copia **sin el apunte de la corrida** (`runLedger`), que compra 1001 tres veces de dos. |
| `test-icono-incrustado.js` | Que el `@icon` vaya **incrustado** como `data:image/png;base64,…` y que el base64 decodifique a un PNG cuadrado de verdad. No comprueba una URL: existe porque un `@icon` remoto hizo que **OpenUserJS rechazara con un 500** la release 1.1.1 de `alienware-arena-arp-tracker` («unsupported file type: undefined») mientras GitHub y GreasyFork la aceptaban sin queja — o sea que el fallo solo se ve en el tercer destino y después de haber pusheado. Que la URL responda 200 con tipo de imagen **no basta**: el favicon de AWA pasaba esas comprobaciones. |

## Lo que el arnés reproduce a propósito

- **El carrusel viene cuatro veces** (`#page-slider-1..4`, las variantes responsive) y repite
  giveaways del listado. Es la trampa en la que cae un `querySelectorAll` sin ámbito: el mismo
  giveaway se cuenta hasta cinco veces. Los conteos del arnés son siempre dentro de
  `#ajax-contents-container .page-contents-list`.
- **El CSS del sitio, en lo que el script da por hecho.** `.display-none { display: none }` no
  es decoración: sin esa regla, jsdom da `display:block` a los contenedores que el sitio tiene
  ocultos y `isSearchActive()` cree que hay una búsqueda delante **siempre**, con lo que no se
  carga nada y los tests salen en verde por el motivo equivocado. Pasó al escribirlos.
- **Las tarjetas de nivel 0 llegan sin control de compra**, que es lo que sirve Indiegala para
  los giveaways de tu nivel en los que ya tienes boleto. Por eso el número de ＋ esperado es
  menor que el de tarjetas: es el estado real, no un fixture incompleto.
- **jsdom no carga imágenes, nunca.** Un `<img>` **con** `src` se queda en `complete: false`
  para siempre (comprobado), así que el barrido por `complete`/`naturalWidth` —que es lo que en
  el navegador detecta una portada caída— aquí no se puede ejercer: lo salta, que es justo lo
  que debe hacer. Lo que sí es fiel es el **evento**: un 404 dispara `error` en el `<img>`, y
  `dispatchEvent` recorre la fase de captura hasta el listener de `document` igual que en el
  navegador. Por eso `test-portada-sin-imagen.js` dispara el evento a mano en vez de fingir
  medidas.
- **`asyncImgLoader` no se define salvo en un caso.** Las imágenes llegan con
  `class="display-none"` y sin `src`; en el sitio las revela ese `<script>` que cierra cada
  fragmento, y aquí se prueban los dos caminos: el del sitio cuando existe, y el respaldo del
  script cuando no.
