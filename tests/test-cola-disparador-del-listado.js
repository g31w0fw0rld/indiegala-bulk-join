// El join de la cola tiene que salir de la tarjeta del LISTADO, no de su copia
// del carrusel.
//
// El carrusel de arriba viene cuatro veces en el HTML (#page-slider-1..4) y va
// ANTES que el listado; sus tarjetas repiten giveaways del listado con el mismo
// onclick. findTrigger recorria el documento en orden y se quedaba con la
// primera coincidencia, o sea la del carrusel: el join salia de ahi, el sitio
// pintaba el exito o el error en esa tarjeta, e isErrorVisible miraba una
// tarjeta que no era la que ve el usuario en el listado.
//
// Ahora busca por orden: listado, luego .card-join (la ficha), y solo al final
// el documento entero. Los dos ultimos casos son esos respaldos: una ficha
// metida a mano (como en test-cola-desde-ficha.js) gana al carrusel, y un
// giveaway que SOLO esta en el carrusel se sigue encontrando ahi.
const { run, pageCells } = require('./harness.js');

const fallos = [];
function ok(cond, msg, extra) {
    if (!cond) fallos.push(msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : ''));
}

function item(gid) {
    return {
        gid: String(gid), title: 'Juego ' + gid, timeLeft: '3 days left',
        fnName: 'joinGiveawayOrAuction', price: 1, fnArg2: 0,
        token: 'TOKEN' + gid, count: 1, done: 0, type: 'single',
        addedAt: Date.now()
    };
}

// Todas con control de compra (lev 3), para que el carrusel tambien lo lleve.
const listado = pageCells(1, 3, { price: 1, lev: 3 });
// El carrusel repite 1001 y 1002 del listado y trae uno propio, 7001.
const carrusel = [listado[0], listado[1], { gid: '7001', title: 'Solo en carrusel', lev: 3, price: 1 }];
const base = {
    current: 1, last: 1, pages: { 1: listado }, carousel: carrusel,
    loadAllPages: false, waitMs: 1500, ejecutarCola: true, esperaCola: 1500
};
const resumen = (r) => r.joins.map(j => ({ gid: j.gid, zona: j.zona, viva: j.anclaViva }));

(async () => {
    // ---- El giveaway esta en el carrusel Y en el listado: gana el listado ----
    const r1 = await run(Object.assign({}, base, { queue: [item(1001)] }));
    ok(r1.joins.length === 1, '[repetido] tenia que salir un join', resumen(r1));
    ok(r1.joins[0] && r1.joins[0].zona === 'listado',
        '[repetido] el join tiene que salir de la tarjeta del listado, no del carrusel', resumen(r1));

    // ---- Una ficha (.card-join) gana al carrusel ----
    const r2 = await run(Object.assign({}, base, {
        queue: [item(7001)],
        cardJoin: { gid: '7001', price: 1, token: 'TOKEN7001' }
    }));
    ok(r2.joins[0] && r2.joins[0].zona === 'ficha',
        '[ficha] con un .card-join del mismo giveaway, el join sale de ahi', resumen(r2));

    // ---- Control: solo en el carrusel, se encuentra igual ----
    const r3 = await run(Object.assign({}, base, { queue: [item(7001)] }));
    ok(r3.joins[0] && r3.joins[0].zona === 'carrusel' && r3.joins[0].anclaViva === true,
        '[control] un giveaway que solo esta en el carrusel se sigue encontrando ahi', resumen(r3));

    if (fallos.length) {
        console.log('FALLOS:');
        fallos.forEach(f => console.log(' - ' + f));
        process.exit(1);
    }
    console.log('TODO OK');
})();
