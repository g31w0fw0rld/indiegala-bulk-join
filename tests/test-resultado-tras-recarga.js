// El resultado de la cola ya no frena la recarga, y sobrevive a ella.
//
// El recuadro «Listo. 9 de 9 entradas exitosas.» se queda puesto hasta que
// pulsas Cerrar, y contaba como «estas haciendo algo» (isUserBusy): la recarga
// de 15 min y la carga de paginas esperaban a que lo cerraras, o sea que en una
// pestaña olvidada no se recargaba nunca —el widget decia «En pausa: cola en
// curso» con la cola acabada—. Ahora el recuadro acabado lleva `data-ig-done`,
// no cuenta, y su contenido se guarda para repintarlo en la pagina nueva.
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
        const tag = '[corrida acabada] ';
        ok(!r.ejecucion || !r.ejecucion.error, tag + 'la cola no llego a correr', r.ejecucion);
        ok(r.recuadro && r.recuadro.acabada === true,
            tag + 'el recuadro de resultado tiene que quedar marcado como acabado', r.recuadro);
        ok(!BUSY.test(r.lineaCargaPaginas),
            tag + 'con la cola acabada el widget no puede seguir diciendo «en pausa: cola en curso» (es lo que frenaba la recarga)', r.lineaCargaPaginas);
        const lr = r.almacen.lastRun;
        ok(lr && r.recuadro && lr.msg === r.recuadro.texto,
            tag + 'el resultado tiene que quedar guardado tal cual se ve, para repintarlo tras recargar', { lr, recuadro: r.recuadro });
        ok(lr && lr.done === 1 && lr.code === null,
            tag + 'con su cuenta y sin motivo de parada', lr);
        ok(r.recuadro && r.recuadro.titulo === 'Queue result' && r.recuadro.franja === null,
            tag + 'acabada, deja de decir «Executing queue» y quita la franja de «en curso»', r.recuadro);
        ok(!r.peticiones.some(p => /\/ajax\/user\/get-data/.test(p)),
            tag + 'nada pregunta por los datos de la cuenta al cargar (el registro de GalaSilver se quito)', r.peticiones);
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
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000,
            lastRun: { msg: 'Done. 9 of 9 entries successful.', done: 9, total: 9, code: null, at: Date.now() - 5 * MIN }
        });
        const tag = '[tras recargar] ';
        ok(r.recuadro && r.recuadro.texto === 'Done. 9 of 9 entries successful.',
            tag + 'el resultado guardado tiene que volver a salir', r.recuadro);
        ok(r.recuadro && r.recuadro.acabada === true,
            tag + 'y como acabado, o la siguiente recarga volveria a quedarse esperando', r.recuadro);
        ok(r.recuadro && r.recuadro.botones.join(',') === 'ig-prog-close',
            tag + 'sin motivo de parada no hay Continuar, solo Cerrar', r.recuadro);
        ok(r.recuadro && r.recuadro.titulo === 'Queue result' && r.recuadro.franja === null,
            tag + 'repintado tras recargar no puede decir que la cola esta corriendo', r.recuadro);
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
        // La misma parada pero con la cola ya vacia: Continuar se decide con la
        // cola de ahora, no con la de entonces.
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000,
            lastRun: { msg: 'Server asked to slow down (2/3)', done: 2, total: 3, code: 'too_fast', at: Date.now() }
        });
        ok(r.recuadro && r.recuadro.botones.join(',') === 'ig-prog-close',
            '[tras recargar, cola vacia] sin nada pendiente no puede ofrecer Continuar', r.recuadro);
    }

    {
        const r = await run({
            current: 1, last: 1, pages: { 1: pageCells(1, 2) }, waitMs: 2000,
            lastRun: { msg: 'Done. 9 of 9 entries successful.', done: 9, total: 9, code: null, at: Date.now() },
            pulsar: [{ sel: '.ig-prog-close' }]
        });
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
