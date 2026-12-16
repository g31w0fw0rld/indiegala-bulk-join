// El tope de boletos de Extra Odds es POR GIVEAWAY, no por tanda.
//
// addToQueue SUMA al item que ya estuviera en la cola, y el modal de encolar
// ofrecia siempre CFG.maxEnqueuePerItem (50) como maximo: dos tandas seguidas
// del mismo giveaway dejaban 100 boletos pendientes. Ahora lo que se puede
// añadir es el tope menos lo que ya espera en la cola, y si no queda nada ni
// se abre el modal: sale un aviso.
//
// Lo pendiente es count - done: los boletos ya comprados de ese item no
// cuentan contra el tope (ya no estan en la cola), los que faltan si.
//
// El control: sin nada en la cola el modal ofrece el tope entero, como antes.
const { run, pageCells } = require('./harness.js');

const fallos = [];
function ok(cond, msg, extra) {
    if (!cond) fallos.push(msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : ''));
}

function item(gid, count, done) {
    return {
        gid: String(gid), title: 'Juego ' + gid, timeLeft: '3 days left',
        fnName: 'joinGiveawayOrAuction', price: 1, fnArg2: 1,
        token: 'TOKEN' + gid, count, done, type: 'bulk',
        addedAt: Date.now()
    };
}

const cartas = pageCells(1, 3, { type: 'extra', price: 1 });
const base = {
    current: 1, last: 1, pages: { 1: cartas }, loadAllPages: false,
    waitMs: 1500, abrirModal: 1002
};
const filaTope = (m) => (m && m.filas || []).find(f => /^Max per giveaway/.test(f)) || null;

(async () => {
    // ---- Ya hay 50 pendientes: ni modal, un aviso ----
    const r1 = await run(Object.assign({}, base, { queue: [item(1002, 50, 0)] }));
    ok(r1.modal && !r1.modal.error, '[50 en cola] el badge tenia que existir', r1.modal);
    ok(r1.modal && r1.modal.abierto === false,
        '[50 en cola] con el tope lleno el modal no se abre', r1.modal);
    ok(r1.toasts.some(t => /already has 50 tickets in the queue/.test(t)),
        '[50 en cola] y se avisa de por que', r1.toasts);
    ok(Array.isArray(r1.colaRestante) && r1.colaRestante.length === 1 && r1.colaRestante[0].count === 50,
        '[50 en cola] la cola no cambia', r1.colaRestante);

    // ---- 45 pendientes: quedan 5 ----
    const r2 = await run(Object.assign({}, base, { queue: [item(1002, 45, 0)] }));
    ok(r2.modal && r2.modal.abierto === true, '[45 en cola] el modal se abre', r2.modal);
    ok(r2.modal && r2.modal.maxCampo === '5',
        '[45 en cola] el campo deja añadir 5, lo que falta hasta 50', r2.modal && r2.modal.maxCampo);
    ok(r2.modal && Number(r2.modal.valorCampo) <= 5,
        '[45 en cola] y no parte de mas de 5', r2.modal && r2.modal.valorCampo);
    ok(filaTope(r2.modal) === 'Max per giveaway: 50',
        '[45 en cola] la fila del tope sigue diciendo el tope, 50, no lo que queda', r2.modal && r2.modal.filas);

    // ---- 30 pedidos y 25 comprados: pendientes 5, quedan 45 ----
    const r3 = await run(Object.assign({}, base, { queue: [item(1002, 30, 25)] }));
    ok(r3.modal && r3.modal.abierto === true && r3.modal.maxCampo === '45',
        '[30 pedidos, 25 comprados] cuentan los 5 pendientes, no los 30', r3.modal && r3.modal.maxCampo);

    // ---- Control: otro giveaway en la cola no resta ----
    const r4 = await run(Object.assign({}, base, { queue: [item(1003, 50, 0)] }));
    ok(r4.modal && r4.modal.abierto === true && r4.modal.maxCampo === '50',
        '[control] el tope es de cada giveaway: 50 de otro no restan', r4.modal && r4.modal.maxCampo);

    // ---- Control: sin cola, el tope entero ----
    const r5 = await run(Object.assign({}, base, { queue: null }));
    ok(r5.modal && r5.modal.abierto === true && r5.modal.maxCampo === '50',
        '[control] sin nada en la cola, 50', r5.modal && r5.modal.maxCampo);
    ok(filaTope(r5.modal) === 'Max per giveaway: 50', '[control] y la fila del tope, 50', r5.modal && r5.modal.filas);

    if (fallos.length) {
        console.log('FALLOS:');
        fallos.forEach(f => console.log(' - ' + f));
        process.exit(1);
    }
    console.log('TODO OK');
})();
