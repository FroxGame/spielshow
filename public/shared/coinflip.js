/* Coinflip fuer alle Seiten: Overlay mit Muenzwurf-Animation (Spieler, Zuschauer, Admin)
   und Bedienfeld fuer den Admin. Das Ergebnis bestimmt der Server (Ereignis `coinflip`).
   Benoetigt shared.js (window.Spielshow). */
(function () {
    'use strict';

    const FLIP_MS = 5000;           // Dauer der Animation (muss zur Sperrzeit im Server passen)
    const RESULT_VISIBLE_MS = 3500; // so lange bleibt das Ergebnis nach der Landung stehen, dann verschwindet alles
    const FULL_TURNS = 4;           // volle Drehungen vor der Landung (langsamer bei längerer Dauer)
    const MAX_RISE_PX = 130;        // maximale Flughöhe der Münze
    const SCREEN_MARGIN_PX = 16;    // Mindestabstand der Münze zum oberen Bildschirmrand
    const PEAK_SCALE = 1.3;         // Münze wirkt oben näher an der Kamera
    const DEFAULT_SIDES = {
        HEADS: { symbol: '👤', caption: 'Kopf' },
        TAILS: { symbol: '1', caption: 'Zahl' }
    };

    function el(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }

    /** Beschriftung einer Seite: eigener Text hat Vorrang, sonst Symbol plus Standardname. */
    function sideInfo(flip, side) {
        const custom = side === 'HEADS' ? flip.heads : flip.tails;
        const fallback = DEFAULT_SIDES[side];
        return custom ? { text: custom, name: custom } : { symbol: fallback.symbol, caption: fallback.caption, name: fallback.caption };
    }

    function fillFace(face, info) {
        face.replaceChildren();
        if (info.text) {
            const text = el('span', 'sp-coin-text', info.text);
            text.style.fontSize = info.text.length > 10 ? '0.85rem' : (info.text.length > 5 ? '1.2rem' : '1.7rem');
            face.appendChild(text);
        } else {
            face.append(el('span', 'sp-coin-symbol', info.symbol), el('span', 'sp-coin-caption', info.caption));
        }
    }

    function createOverlay() {
        const overlay = el('div', 'sp-coin-overlay');
        const stage = el('div', 'sp-coin-stage');
        const lift = el('div', 'sp-coin-lift');
        const coin = el('div', 'sp-coin');
        const front = el('div', 'sp-coin-face sp-coin-front');
        const back = el('div', 'sp-coin-face sp-coin-back');
        const result = el('div', 'sp-coin-result');
        coin.append(front, back);
        lift.appendChild(coin);
        stage.appendChild(lift);
        overlay.append(stage, result);
        document.body.appendChild(overlay);

        let hideTimer = null;
        let animations = [];
        const close = () => {
            if (hideTimer) window.clearTimeout(hideTimer);
            hideTimer = null;
            animations.forEach(animation => animation.cancel());
            animations = [];
            overlay.classList.remove('sp-visible');
        };
        overlay.addEventListener('click', close);

        function play(flip) {
            close();
            fillFace(front, sideInfo(flip, 'HEADS'));
            fillFace(back, sideInfo(flip, 'TAILS'));
            result.textContent = '';
            result.classList.remove('sp-shown');
            overlay.classList.add('sp-visible');

            const degrees = FULL_TURNS * 360 + (flip.result === 'TAILS' ? 180 : 0);
            const spin = coin.animate(
                [{ transform: 'rotateX(0deg)' }, { transform: `rotateX(${degrees}deg)` }],
                { duration: FLIP_MS, easing: 'cubic-bezier(0.3, 0.2, 0.3, 1)', fill: 'forwards' }
            );
            // Flughöhe so begrenzen, dass die Münze auch bei kleinen Bildschirmen oben nicht abgeschnitten wird
            const size = stage.getBoundingClientRect().height;
            const room = stage.getBoundingClientRect().top - SCREEN_MARGIN_PX - (size * (PEAK_SCALE - 1)) / 2;
            const rise = Math.max(0, Math.min(MAX_RISE_PX, room));
            const toss = lift.animate(
                [
                    { transform: 'translateY(0) scale(1)', offset: 0 },
                    { transform: `translateY(-${rise}px) scale(${PEAK_SCALE})`, offset: 0.45, easing: 'ease-in' },
                    { transform: 'translateY(0) scale(1)', offset: 1 }
                ],
                { duration: FLIP_MS, easing: 'ease-out', fill: 'forwards' }
            );
            animations = [spin, toss];
            spin.finished.then(() => {
                result.textContent = sideInfo(flip, flip.result).name;
                result.classList.add('sp-shown');
                hideTimer = window.setTimeout(close, RESULT_VISIBLE_MS);
                document.dispatchEvent(new CustomEvent('spielshow:coinflip-landed', { detail: flip }));
            }).catch(() => { /* abgebrochen durch neuen Wurf oder Klick */ });
        }

        return { play };
    }

    /** Zeigt jeden Wurf, den der Server schickt. Auf jeder Seite einmal aufrufen. */
    function initCoinflip(socket) {
        const overlay = createOverlay();
        socket.off('coinflip');
        socket.on('coinflip', overlay.play);
    }

    /** Admin-Panel: optionale Beschriftung beider Seiten und der Wurf-Button. */
    function createAdminCoinflipControls({ socket, container }) {
        container.replaceChildren();
        const heading = el('h3', '', '🪙 Coinflip');
        const headsInput = el('input');
        const tailsInput = el('input');
        [[headsInput, 'Seite 1 (leer = Kopf)'], [tailsInput, 'Seite 2 (leer = Zahl)']].forEach(([input, placeholder]) => {
            input.type = 'text';
            input.maxLength = 20;
            input.placeholder = placeholder;
        });
        const button = el('button', '', 'Münze werfen');
        const status = el('span', 'sp-coin-admin-status', '');
        let busy = false;

        button.addEventListener('click', () => {
            if (busy) return;
            busy = true;
            button.disabled = true;
            status.textContent = 'Münze fliegt...';
            socket.emit('adminCoinflip', { heads: headsInput.value, tails: tailsInput.value });
            window.setTimeout(() => { busy = false; button.disabled = false; }, FLIP_MS);
        });

        // Nur den eigenen alten Handler entfernen (ohne Handler-Argument würde off() auch das Overlay abmelden)
        if (container.coinflipHandler) socket.off('coinflip', container.coinflipHandler);
        container.coinflipHandler = flip => {
            const result = sideInfo(flip, flip.result).name;
            document.addEventListener('spielshow:coinflip-landed', function onLanded(event) {
                if (event.detail.id !== flip.id) return;
                document.removeEventListener('spielshow:coinflip-landed', onLanded);
                status.textContent = `Ergebnis: ${result}`;
            });
        };
        socket.on('coinflip', container.coinflipHandler);

        container.append(heading, headsInput, tailsInput, button, status);
    }

    window.Spielshow.initCoinflip = initCoinflip;
    window.Spielshow.createAdminCoinflipControls = createAdminCoinflipControls;
}());
