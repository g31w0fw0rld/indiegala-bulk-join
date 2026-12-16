// La cola es UNA para todas las pestañas de /giveaways.
//
// `queue` era una copia en memoria que se leia una sola vez al cargar, y cada
// saveQueue() escribia la copia entera. Con dos pestañas abiertas, lo que se
// encolaba en una se perdia en cuanto se tocaba la cola en la otra, y una
// corrida seguia comprando lo que la otra pestaña ya habia quitado. Ahora se
// relee antes de cada cambio y al principio de cada vuelta de la corrida, y un
// listener de `storage` repinta el panel cuando la cambia otra pestaña.
//
// Aqui hay dos ventanas de jsdom con el script de verdad, que comparten lo que
// comparten dos pestañas: el almacen del gestor (GM_*) y un localStorage que,
// como el del navegador, avisa con un evento `storage` a las OTRAS pestañas
// —nunca a la que escribio— y en una tarea aparte.
//
// Los dos ultimos casos no son contra el codigo viejo —que no relee, y por eso
// no se deja pisar—, sino la garantia de que la relectura no pisa lo que la
// corrida acaba de hacer: alguien escribe una cola VIEJA a mitad de corrida
// (otra pestaña con la version anterior abierta) y la corrida no tiene que
// volver a comprar lo ya comprado. Su control negativo es una copia del script
// sin el apunte de la corrida (runLedger), via IG_SCRIPT.
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const { html, cell, pageCells } = require('./harness.js');

const SCRIPT_PATH = process.env.IG_SCRIPT || __dirname + '/../indiegala-bulk-join.user.js';
const CODE = fs.readFileSync(SCRIPT_PATH, 'utf8');
const KEY = 'ig-st-queue';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const fallos = [];
function ok(cond, msg, extra) {
    if (!cond) fallos.push(msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : ''));
}

function item(gid, count = 1, done = 0) {
    return {
        gid: String(gid), title: 'Juego ' + gid, timeLeft: '3 days left',
        fnName: 'joinGiveawayOrAuction', price: 1, fnArg2: 0,
        token: 'TOKEN' + gid, count, done, type: count > 1 ? 'bulk' : 'single',
        addedAt: Date.now()
    };
}

// Dos pestañas sobre el mismo almacen. Devuelve las dos y el almacen, para
// poder escribir en el "como otra pestaña" (la tercera, la de la version vieja).
function abrirPestanas(cola, n = 2) {
    const gm = new Map();
    gm.set('ig-bulk-settings', JSON.stringify({
        hideEntered: false, showIgnored: false, balanceMin: false, queueMin: false,
        rememberFilters: false, loadAllPages: false,
        filters: { sort: 'expiry', order: 'asc', level: 'all', search: '', page: 1 }
    }));
    gm.set(KEY, JSON.stringify(cola));
    const ls = new Map([[KEY, JSON.stringify(cola)]]);
    const ventanas = [];
    // localStorage compartido: el evento sale hacia las demas, en otra tarea.
    const avisar = (origen, key, oldValue, newValue) => {
        for (const v of ventanas) {
            if (v === origen) continue;
            setTimeout(() => {
                try { v.dispatchEvent(new v.StorageEvent('storage', { key, oldValue, newValue })); } catch (_) {}
            }, 0);
        }
    };
    const storageDe = (w) => ({
        getItem: (k) => (ls.has(k) ? ls.get(k) : null),
        setItem: (k, v) => { const old = ls.has(k) ? ls.get(k) : null; ls.set(k, String(v)); avisar(w, k, old, String(v)); },
        removeItem: (k) => { const old = ls.has(k) ? ls.get(k) : null; ls.delete(k); avisar(w, k, old, null); },
        clear: () => { ls.clear(); avisar(w, null, null, null); },
        key: (i) => Array.from(ls.keys())[i] || null,
        get length() { return ls.size; }
    });

    const cartas = pageCells(1, 4, { price: 1, lev: 3 });
    const pestanas = [];
    for (let i = 0; i < n; i++) {
        const vc = new VirtualConsole();
        const logs = [];
        vc.on('jsdomError', e => logs.push('jsdomError: ' + e.message));
        vc.on('error', (...a) => logs.push('error: ' + a.map(String).join(' ')));
        const dom = new JSDOM(html({
            current: 1, last: 1, level: 'all', total: cartas.length,
            cells: cartas.map(cell), carousel: [],
            wheel: 'baseline', search: false, busy: false, saldo: 10
        }), { url: 'https://www.indiegala.com/giveaways', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
        const w = dom.window;
        ventanas.push(w);
        Object.defineProperty(w, 'localStorage', { value: storageDe(w), configurable: true });
        w.GM_getValue = (k, d) => (gm.has(k) ? gm.get(k) : d);
        w.GM_setValue = (k, v) => gm.set(k, v);
        w.unsafeWindow = w;
        w.pageParam = 1; w.sortParam = 'expiry'; w.sortOrderParam = 'asc'; w.levelParam = 'all';
        w.loadGiveawaysListContents = () => {};
        w.alert = () => {};
        w.GM_notification = () => {};
        w.Element.prototype.scrollIntoView = function () {};
        w.fetch = async () => ({ ok: true, status: 200, json: async () => ({ status: 'ok', html: '', current_page: 1 }), text: async () => '' });
        const cbs = [];
        w.jQuery = () => ({ ajaxComplete: (cb) => { cbs.push(cb); } });
        const joins = [];
        w.joinGiveawayOrAuction = function (el, ev, gid) {
            joins.push(String(gid));
            setTimeout(() => cbs.forEach(cb => { try { cb({}, { responseJSON: { status: 'ok', silver_tot: 100 } }, { url: '/giveaways/join' }); } catch (_) {} }), 5);
        };
        w.eval(CODE);
        pestanas.push({ w, joins, logs });
    }
    // "Otra pestaña" que escribe sin releer: la version anterior del script.
    const escribirComoOtra = (cola) => {
        const v = JSON.stringify(cola);
        gm.set(KEY, v);
        const old = ls.get(KEY) || null;
        ls.set(KEY, v);
        avisar(null, KEY, old, v);
    };
    const almacen = () => { try { return JSON.parse(ls.get(KEY) || '[]'); } catch (_) { return null; } };
    const cerrar = () => pestanas.forEach(p => { try { p.w.close(); } catch (_) {} });
    return { pestanas, escribirComoOtra, almacen, cerrar };
}

const filasPanel = (w) => Array.from(w.document.querySelectorAll('#ig-q-panel .ig-q-li')).map(li => li.dataset.gid);
const pulsar = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const pendientes = (cola) => (cola || []).map(q => q.gid + ':' + q.done + '/' + q.count);
async function hasta(cond, ms) {
    const fin = Date.now() + ms;
    while (Date.now() < fin) { if (cond()) return true; await sleep(50); }
    return cond();
}
async function ejecutar(p) {
    pulsar(p.w, p.w.document.querySelector('#ig-q-exec'));
    await sleep(200);
    pulsar(p.w, p.w.document.querySelector('#ig-bulk-modal .ig-confirm'));
}
const corridaAcabada = (p) => !!p.w.document.querySelector('#ig-bulk-progress-overlay[data-ig-done]');

(async () => {
    // ---- 1. Sin corrida: lo encolado en B lo ve A, y A no lo borra ----
    {
        const t = abrirPestanas([item(1001)]);
        const [A, B] = t.pestanas;
        await sleep(1500);
        ok(filasPanel(A.w).join() === '1001' && filasPanel(B.w).join() === '1001',
            '[sin corrida] las dos pestañas arrancan con la misma cola', { A: filasPanel(A.w), B: filasPanel(B.w) });
        const mas = Array.from(B.w.document.querySelectorAll('#ajax-contents-container .ig-q-btn')).find(b => b.dataset.gid === '1002');
        ok(!!mas, '[sin corrida] B tiene el ＋ de 1002');
        pulsar(B.w, mas);
        await sleep(500);
        ok(filasPanel(A.w).join() === '1001,1002',
            '[sin corrida] lo que B encola aparece en el panel de A sin recargar', filasPanel(A.w));
        const masA = Array.from(A.w.document.querySelectorAll('#ajax-contents-container .ig-q-btn')).find(b => b.dataset.gid === '1002');
        ok(masA && masA.classList.contains('ig-q-btn-active'),
            '[sin corrida] y el ＋ de 1002 en A pasa a «en cola»', masA && masA.className);
        pulsar(A.w, A.w.document.querySelector('#ig-q-panel .ig-q-it-rem[data-gid="1001"]'));
        await sleep(500);
        ok(t.almacen().map(q => q.gid).join() === '1002',
            '[sin corrida] A quita 1001 y lo que B encolo sigue en la cola', pendientes(t.almacen()));
        ok(filasPanel(B.w).join() === '1002',
            '[sin corrida] y B ve que A quito 1001', filasPanel(B.w));
        t.cerrar();
    }

    // ---- 2. Con corrida en A: lo que B quita, A no lo compra ----
    {
        const t = abrirPestanas([item(1001), item(1002), item(1003)]);
        const [A, B] = t.pestanas;
        await sleep(1500);
        await ejecutar(A);
        // El primer join sale enseguida; despues la pausa entre joins (2,5-5 s).
        await hasta(() => A.joins.length >= 1, 3000);
        await sleep(300);
        ok(filasPanel(B.w).join() === '1002,1003',
            '[corrida] B ve que A ya compro 1001', filasPanel(B.w));
        pulsar(B.w, B.w.document.querySelector('#ig-q-panel .ig-q-it-rem[data-gid="1003"]'));
        await hasta(() => corridaAcabada(A), 15000);
        ok(A.joins.join() === '1001,1002',
            '[corrida] A no compra 1003, que B quito a mitad de corrida', A.joins);
        ok(t.almacen().length === 0, '[corrida] la cola acaba vacia', pendientes(t.almacen()));
        ok(B.joins.length === 0, '[corrida] B no compro nada', B.joins);
        t.cerrar();
    }

    // ---- 3. Una cola vieja escrita a mitad de corrida no baja el `done` ----
    {
        const t = abrirPestanas([item(1001, 2), item(1002)]);
        const [A] = t.pestanas;
        await sleep(1500);
        await ejecutar(A);
        await hasta(() => A.joins.length >= 1, 3000);
        await sleep(300);
        // Otra pestaña con la version anterior guarda la cola que tenia al
        // cargar: 1001 con 0 de 2, como si A no hubiera comprado nada.
        t.escribirComoOtra([item(1001, 2), item(1002)]);
        await hasta(() => corridaAcabada(A), 15000);
        ok(A.joins.join() === '1001,1001,1002',
            '[cola vieja] 1001 se compra 2 veces, las que se pidieron, y no 3', A.joins);
        ok(t.almacen().length === 0, '[cola vieja] la cola acaba vacia', pendientes(t.almacen()));
        t.cerrar();
    }

    // ---- 4. Ni repesca un item que la corrida ya termino ----
    {
        const t = abrirPestanas([item(1001), item(1002)]);
        const [A] = t.pestanas;
        await sleep(1500);
        await ejecutar(A);
        await hasta(() => A.joins.length >= 1, 3000);
        await sleep(300);
        t.escribirComoOtra([item(1001), item(1002)]);
        await hasta(() => corridaAcabada(A), 15000);
        ok(A.joins.join() === '1001,1002',
            '[repesca] 1001 ya se compro en esta corrida: no se vuelve a comprar', A.joins);
        // No se borra: si otra pestaña lo volvio a encolar a proposito, es
        // para la corrida siguiente, que lo enseñara en su confirmacion.
        ok(t.almacen().map(q => q.gid).join() === '1001',
            '[repesca] y se queda en la cola para la siguiente, sin borrarlo', pendientes(t.almacen()));
        t.cerrar();
    }

    if (fallos.length) {
        console.log('FALLOS:');
        fallos.forEach(f => console.log(' - ' + f));
        process.exit(1);
    }
    console.log('TODO OK');
    process.exit(0);
})();
