// El resultado de la cola ya no frena la recarga, y sobrevive a ella mientras
// quede algo pendiente.
//
// El recuadro «Listo. 9 de 9 entradas exitosas.» se queda puesto hasta que
// pulsas Cerrar, y contaba como «estas haciendo algo» (isUserBusy): la recarga
// de 15 min y la carga de paginas esperaban a que lo cerraras, o sea que en una
// pestaña olvidada no se recargaba nunca —el widget decia «En pausa: cola en
// curso» con la cola acabada—. Ahora el recuadro acabado lleva `data-ig-done`,
// no cuenta, y su contenido se guarda para repintarlo en la pagina nueva.
//
// Desde el 2026-12-14, solo si a la cola le queda algo: una cola acabada sin
// pendientes no tiene nada que hacer, y su recuadro volvia en cada recarga
// hasta que lo cerrabas. Ahora se lee al momento y la recarga lo descarta, igual
// que uno guardado cuya cola se vacio despues. Vuelve lo que pide algo: una
// parada con Continuar, o boletos esperando saldo.
const { run, pageCells } = require('./harness.js');

const fallos = [];
function ok(cond, msg, extra) {
    if (!cond) fallos.push(msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : ''));
}

function item(gid, price) {
    return {
        gid: String(gid), title: 'Juego ' + gid, timeLeft: '3 days left',
        fnName: 'joinGiveawayOrAuction', price, fnArg2: 0,
        token: 'TOKEN' + gid, count: 1, done: 0, type: 'single',
        addedAt: Date.now()
    };
}

const MIN = 60 * 1000;
// jsdom declara navigator.languages en ingles, asi que los textos son los
// ingleses. La linea de «en pausa» se busca en los dos idiomas igual.
const BUSY = /On hold: queue running|En pausa: cola en curso/;

(async () => {
    {
        const cartas = pageCells(1, 2, { price: 1 });
        const r = await run({
            current: 1, last: 1, pages: { 1: cartas },
            loadAllPages: true, waitMs: 2000, esperaCola: 5000, saldo: 10,
            queue: [item(1001, 1)], ejecutarCola: true,
            joinResponses: [{ status: 'ok', silver_tot: 9 }]
        });
        const tag = '[corrida acabada sin pendientes] ';
        ok(!r.ejecucion || !r.ejecucion.error, tag + 'la cola no llego a correr', r.ejecucion);
        ok(r.recuadro && r.recuadro.acabada === true,
            tag + 'el recuadro de resultado tiene que quedar marcado como acabado', r.recuadro);
        ok(r.recuadro && /1 of 1/.test(r.recuadro.texto),
            tag + 'y se ve al momento, con su cuenta', r.recuadro);
        ok(!BUSY.test(r.lineaCargaPaginas),
            tag + 'con la cola acabada el widget no puede seguir diciendo «en pausa: cola en curso» (es lo que frenaba la recarga)', r.lineaCargaPaginas);
        ok(r.almacen.lastRun === null,
            tag + 'no se guarda: sin nada pendiente, la siguiente recarga no lo vuelve a pintar', r.almacen.lastRun);
        ok(r.recuadro && r.recuadro.titulo === 'Queue result' && r.recuadro.franja === null,
            tag + 'acabada, deja de decir «Executing queue» y quita la franja de «en curso»', r.recuadro);
        ok(!r.peticiones.some(p => /\/ajax\/user\/get-data/.test(p)),
            tag + 'nada pregunta por los datos de la cuenta al cargar (el registro de GalaSilver se quito)', r.peticiones);
    }

    {
        // Control: la misma corrida, pero el servidor la para con un boleto
        // todavia en la cola. Eso si se guarda, tal cual se ve.
        const cartas = pageCells(1, 2, { price: 1 });
        const r = await run({
            current: 1, last: 1, pages: { 1: cartas },
            loadAllPages: true, waitMs: 2000, esperaCola: 5000, saldo: 10,
            queue: [item(1001, 1), item(1003, 1)], ejecutarCola: true,
            joinResponses: [{ status: 'too_fast' }]
        });
        const tag = '[corrida parada con pendientes] ';
        ok(!r.ejecucion || !r.ejecucion.error, tag + 'la cola no llego a correr', r.ejecucion);
        const lr = r.almacen.lastRun;
        ok(lr && r.recuadro && lr.msg === r.recuadro.texto,
            tag + 'el resultado tiene que quedar guardado tal cual se ve, para repintarlo tras recargar', { lr, recuadro: r.recuadro });
        ok(lr && lr.code === 'too_fast' && lr.done === 0,
            tag + 'con su cuenta y su motivo de parada', lr);
    }

    {
        // Control: con una corrida EN MARCHA (recuadro sin la marca) la carga
        // de paginas tiene que seguir en pausa. Es lo que protege de recargar a
        // mitad de cola.
        const r = await run({
            current: 1, last: 2, pages: { 1: pageCells(1, 2), 2: pageCells(2, 2) },
            loadAllPages: true, busy: true, waitMs: 2000
        });
        ok(BUSY.test(r.lineaCargaPaginas),
            '[control: corrida en marcha] el recuadro sin acabar tiene que seguir frenando', r.lineaCargaPaginas);
        ok(r.peticiones.length === 0,
            '[control: corrida en marcha] y no se pide ninguna pagina', r.peticiones);
    }

    {
        // Lo que pidio el usuario: un resultado guardado de una cola que ya no
        // tiene nada no vuelve a salir. Puede venir de antes de este cambio, que
        // lo guardaba siempre.
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000,
            lastRun: { msg: 'Done. 9 of 9 entries successful.', done: 9, total: 9, code: null, at: Date.now() - 5 * MIN }
        });
        const tag = '[tras recargar, cola acabada] ';
        ok(r.recuadro === null, tag + 'sin nada pendiente, el resultado no se repinta', r.recuadro);
        ok(r.almacen.lastRun === null,
            tag + 'y se olvida, o volveria a decidirse en cada recarga', r.almacen.lastRun);
    }

    {
        // Con boletos esperando saldo, el resultado sigue volviendo.
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000, saldo: 10,
            queue: [item(1004, 50)],
            lastRun: { msg: 'Done. 2 of 3 successful · 1 lack balance.', done: 2, total: 3, code: null, at: Date.now() - 5 * MIN }
        });
        const tag = '[tras recargar, con pendientes] ';
        ok(r.recuadro && r.recuadro.texto === 'Done. 2 of 3 successful · 1 lack balance.',
            tag + 'el resultado guardado tiene que volver a salir', r.recuadro);
        ok(r.recuadro && r.recuadro.acabada === true,
            tag + 'y como acabado, o la siguiente recarga volveria a quedarse esperando', r.recuadro);
        ok(r.recuadro && r.recuadro.botones.join(',') === 'ig-prog-close',
            tag + 'sin motivo de parada no hay Continuar, solo Cerrar', r.recuadro);
        ok(r.recuadro && r.recuadro.titulo === 'Queue result' && r.recuadro.franja === null,
            tag + 'repintado tras recargar no puede decir que la cola esta corriendo', r.recuadro);
        ok(r.almacen.lastRun && r.almacen.lastRun.done === 2,
            tag + 'y sigue guardado hasta que lo cierres', r.almacen.lastRun);
    }

    {
        // Parada recuperable con cola pendiente: Continuar tiene que volver.
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2, { price: 1 }) }, waitMs: 2000,
            queue: [item(1002, 1)],
            lastRun: { msg: 'Server asked to slow down (2/3)', done: 2, total: 3, code: 'too_fast', at: Date.now() }
        });
        ok(r.recuadro && r.recuadro.botones.join(',') === 'ig-prog-close,ig-prog-continue',
            '[tras recargar, parada recuperable] tiene que volver con Continuar', r.recuadro);
    }

    {
        // La misma parada pero con la cola ya vacia: se decide con la cola de
        // ahora, no con la de entonces, y sin nada pendiente no vuelve.
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000,
            lastRun: { msg: 'Server asked to slow down (2/3)', done: 2, total: 3, code: 'too_fast', at: Date.now() }
        });
        ok(r.recuadro === null,
            '[tras recargar, parada con la cola ya vacia] no queda nada a lo que se refiera: no vuelve', r.recuadro);
        ok(r.almacen.lastRun === null,
            '[tras recargar, parada con la cola ya vacia] y se olvida', r.almacen.lastRun);
    }

    {
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000, saldo: 10,
            queue: [item(1005, 50)],
            lastRun: { msg: 'Done. 2 of 3 successful · 1 lack balance.', done: 2, total: 3, code: null, at: Date.now() },
            pulsar: [{ sel: '.ig-prog-close' }]
        });
        ok(r.clics[0] && r.clics[0].encontrado === true,
            '[Cerrar] el recuadro tenia que estar para pulsarlo (si no, lo de abajo no prueba nada)', r.clics);
        ok(r.recuadro === null, '[Cerrar] el recuadro tiene que irse', r.recuadro);
        ok(r.almacen.lastRun === null,
            '[Cerrar] y olvidarse: si no, cada recarga lo volveria a pintar', r.almacen.lastRun);
    }

    if (fallos.length) {
        console.log('FALLOS: ' + fallos.join(' | '));
        process.exitCode = 1;
    } else {
        console.log('TODO OK');
    }
})();
