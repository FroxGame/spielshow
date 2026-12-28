/* Gemeinsamer Diagramm-Baustein fuer das Spiel "Diagramme" (Admin, Spieler, Zuschauer).
   Zeichnet das vorgegebene Diagramm, die Loesung und die Teamlinien auf ein Canvas.
   Koordinaten der Zeichnungen: u = Position (0..1 ueber alle Werte), v = Hoehe (0..1 ueber die Achse). */
(function () {
    'use strict';

    const WIDTH = 1000;
    const HEIGHT = 560;
    const PAD = { left: 84, right: 24, top: 40, bottom: 48 };
    const PLOT_WIDTH = WIDTH - PAD.left - PAD.right;
    const PLOT_HEIGHT = HEIGHT - PAD.top - PAD.bottom;
    const Y_TICKS = 5;
    const MAX_X_LABELS = 6;
    const COLORS = { background: '#1c202c', grid: '#333b52', text: '#a4b0be', original: '#e8ecf4', solution: '#ffd166' };

    const formatNumber = (value, digits = 1) => Number(value).toLocaleString('de-DE', { maximumFractionDigits: digits });
    const toX = u => PAD.left + u * PLOT_WIDTH;
    const toY = v => PAD.top + (1 - v) * PLOT_HEIGHT;

    function strokeLine(ctx, points, color, width, dash) {
        if (points.length < 2) return;
        ctx.beginPath();
        points.forEach((point, index) => (index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(dash || []);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    function fillDot(ctx, point, radius, color) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }

    function drawGrid(ctx, game) {
        const range = game.yMax - game.yMin;
        ctx.font = '16px sans-serif';
        ctx.fillStyle = COLORS.text;
        ctx.strokeStyle = COLORS.grid;
        ctx.lineWidth = 1;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= Y_TICKS; i++) {
            const y = toY(i / Y_TICKS);
            ctx.beginPath();
            ctx.moveTo(PAD.left, y);
            ctx.lineTo(WIDTH - PAD.right, y);
            ctx.stroke();
            ctx.fillText(formatNumber(game.yMin + (range * i) / Y_TICKS, 2), PAD.left - 10, y);
        }
        const count = game.xLabels.length;
        const step = Math.ceil(count / MAX_X_LABELS);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let i = 0; i < count; i += step) ctx.fillText(game.xLabels[i], toX(i / (count - 1)), HEIGHT - PAD.bottom + 12);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(game.unit ? `${game.yLabel} (${game.unit})` : game.yLabel, PAD.left, PAD.top - 14);
    }

    function dataPoint(game, values, index) {
        const count = game.xLabels.length;
        return { x: toX(index / (count - 1)), y: toY((values[index] - game.yMin) / (game.yMax - game.yMin)) };
    }

    function drawSeries(ctx, game, values, from, to, color, dash) {
        const points = [];
        for (let i = from; i <= to; i++) points.push(dataPoint(game, values, i));
        strokeLine(ctx, points, color, 4, dash);
    }

    const hiddenCountOf = game => game.xLabels.length - game.shownCount;
    const hiddenPoint = (game, index, v) => ({ x: toX((game.shownCount + index) / (game.xLabels.length - 1)), y: toY(v) });
    const isComplete = values => Array.isArray(values) && values.length > 0 && typeof values[values.length - 1] === 'number';

    const MAX_CONTROL_POINTS = 15;

    /** Stellen, an denen man die fertige Linie anfassen kann: hoechstens 15, gleichmaessig verteilt, die letzte ist der rechte Rand. */
    function controlIndices(hiddenCount) {
        const count = Math.min(MAX_CONTROL_POINTS, hiddenCount);
        return Array.from({ length: count }, (_, j) => Math.round(((j + 1) * hiddenCount) / count) - 1);
    }

    function drawHandle(ctx, point, color) {
        fillDot(ctx, point, 10, '#ffffff');
        fillDot(ctx, point, 7, color);
    }

    /**
     * Zeichnungen der Teams: Linie durch alle gesetzten Werte, ohne Punkte. Nur fuer das Team handlesTeam
     * (Linie hat den rechten Rand erreicht) erscheint der Punkt activeHandle, solange er angefasst oder ueberfahren wird.
     */
    function drawTeamLines(ctx, game, drawings, colors, handlesTeam, activeHandle) {
        const anchor = dataPoint(game, game.visibleValues, game.shownCount - 1);
        Object.entries(drawings || {}).forEach(([team, values]) => {
            if (!Array.isArray(values)) return;
            const dots = [];
            values.forEach((v, index) => { if (typeof v === 'number') dots.push(hiddenPoint(game, index, v)); });
            if (!dots.length) return;
            const path = [anchor, ...dots];
            const color = colors[team] || '#ffffff';
            // Geschlossen: fehlendes Stueck bis zum rechten Rand als waagerechte Linie
            if (game.drawingClosed && path[path.length - 1].x < toX(1)) path.push({ x: toX(1), y: path[path.length - 1].y });
            strokeLine(ctx, path, color, 4);
            if (team === handlesTeam && isComplete(values) && typeof values[activeHandle] === 'number') {
                drawHandle(ctx, hiddenPoint(game, activeHandle, values[activeHandle]), color);
            }
        });
    }
    function drawPlaceholder(ctx) {
        ctx.fillStyle = COLORS.text;
        ctx.font = '24px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Warte auf das nächste Diagramm...', WIDTH / 2, HEIGHT / 2);
    }

    /**
     * Erzeugt ein Diagramm auf dem Canvas.
     * render({ game, drawings, solution, colors, handlesTeam, activeHandle }): game = Spielstate, drawings = Werte je Team (Array je Zeitpunkt
     * der noch zu zeichnenden Punkte, null = nicht gezeichnet), solution = alle Werte oder null, colors = Teamfarben,
     * handlesTeam = Team, dessen fertige Linie anfassbar ist, activeHandle = Index des gerade angefassten Punkts (optional).
     * locate(event) rechnet einen Zeigerpunkt in Canvas-Koordinaten und { u, v } um.
     * nearestHandle(game, values, located, radiusCssPx) liefert den Index des Griffs unter dem Zeiger oder null.
     */
    function createDiagramChart(canvas) {
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        const ctx = canvas.getContext('2d');

        function render({ game, drawings, solution, colors, handlesTeam, activeHandle }) {
            ctx.clearRect(0, 0, WIDTH, HEIGHT);
            ctx.fillStyle = COLORS.background;
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
            if (!game || game.phase === 'IDLE' || !game.xLabels.length) { drawPlaceholder(ctx); return; }

            const anchorX = toX((game.shownCount - 1) / (game.xLabels.length - 1));
            ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
            ctx.fillRect(anchorX, PAD.top, WIDTH - PAD.right - anchorX, PLOT_HEIGHT);
            drawGrid(ctx, game);
            drawSeries(ctx, game, game.visibleValues, 0, game.shownCount - 1, COLORS.original);
            if (solution) {
                const dash = game.solution ? [] : [10, 8];
                drawSeries(ctx, game, solution, game.shownCount - 1, solution.length - 1, COLORS.solution, dash);
            }
            drawTeamLines(ctx, game, drawings, colors || {}, handlesTeam, activeHandle);
            fillDot(ctx, dataPoint(game, game.visibleValues, game.shownCount - 1), 6, COLORS.original);
        }

        function locate(event) {
            const rect = canvas.getBoundingClientRect();
            const scale = WIDTH / rect.width;
            const x = (event.clientX - rect.left) * scale;
            const y = (event.clientY - rect.top) * (HEIGHT / rect.height);
            return { x, y, u: (x - PAD.left) / PLOT_WIDTH, v: 1 - (y - PAD.top) / PLOT_HEIGHT, scale };
        }

        function nearestHandle(game, values, located, radiusCssPx) {
            if (!isComplete(values)) return null;
            const limit = radiusCssPx * located.scale;
            let best = null;
            let bestDistance = limit;
            controlIndices(values.length).forEach(index => {
                if (typeof values[index] !== 'number') return;
                const point = hiddenPoint(game, index, values[index]);
                const distance = Math.hypot(point.x - located.x, point.y - located.y);
                if (distance <= bestDistance) { best = index; bestDistance = distance; }
            });
            return best;
        }

        return { render, locate, nearestHandle };
    }

    const FLUSH_MS = 60;        // Striche werden in kleinen Paketen an den Server geschickt
    const RELEASE_MS = 1500;    // so lange gilt die lokale Zeichnung nach dem Loslassen hoechstens
    const HANDLE_RADIUS_MOUSE = 22;
    const HANDLE_RADIUS_TOUCH = 34;

    const clamp01 = value => Math.min(1, Math.max(0, value));

    function sameValues(first, second) {
        if (!first || !second || first.length !== second.length) return false;
        return first.every((value, index) => value === second[index]);
    }

    /**
     * Zeichnen per Ziehen (Maus, Finger, Stift):
     * - Gedrueckt halten und ueber den grauen Bereich ziehen. Die Linie startet am letzten gezeichneten Punkt
     *   (oder am Startpunkt des Diagramms). Wer weiter rechts beginnt, bekommt die Luecke geradlinig gefuellt.
     * - Abschnitte lassen sich durch erneutes Ziehen neu uebermalen.
     * - Hat die Linie den rechten Rand erreicht, lassen sich 15 Stellen der Linie anfassen und senkrecht ziehen (die Werte
     *   dazwischen ziehen weich mit, die Nachbarstellen bleiben stehen). Der Punkt erscheint nur beim Ueberfahren/Anfassen.
     * Optionen: chart (createDiagramChart), canvas, getGame(), getDrawing() (Stand vom Server fuer das eigene Team),
     * canEdit(), send({ start, points: [{ i, v }] }). Rueckgabe: current() = Werte zum Zeichnen,
     * activeHandle() = angefasster oder ueberfahrener Punkt, onServerView() nach jedem neuen Serverstand, refresh() nach Zustandswechseln, reset() vor Rueckgaengig/Loeschen,
     * setOnChange(fn) fuer Neuzeichnen.
     */
    function createDiagramEditor({ canvas, chart, getGame, getDrawing, canEdit, send }) {
        let local = null;
        let drag = null;
        let pending = {};
        let startPending = false;
        let flushTimer = null;
        let releaseTimer = null;
        let hover = null;                    // ueberfahrener Steuerpunkt (nur Maus)
        let onChange = () => {};

        function copyDrawing(game) {
            const server = getDrawing();
            return Array.from({ length: hiddenCountOf(game) }, (_, index) => (server && typeof server[index] === 'number' ? server[index] : null));
        }

        const anchorValue = game => (game.visibleValues[game.shownCount - 1] - game.yMin) / (game.yMax - game.yMin);

        function indexFor(game, u) {
            const raw = Math.round(u * (game.xLabels.length - 1)) - game.shownCount;
            return Math.min(hiddenCountOf(game) - 1, Math.max(0, raw));
        }

        function highestSet(values) {
            let last = -1;
            values.forEach((value, index) => { if (value !== null) last = index; });
            return last;
        }

        function flush() {
            flushTimer = null;
            const points = Object.entries(pending).map(([index, v]) => ({ i: Number(index), v }));
            pending = {};
            if (!points.length) return;
            send({ start: startPending, points });
            startPending = false;
        }

        function setValue(index, v) {
            const value = clamp01(v);
            if (local[index] === value) return;
            local[index] = value;
            pending[index] = value;
            if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
        }

        /** Setzt alle Werte zwischen zwei Positionen geradlinig (from darf -1 = Startpunkt sein). */
        function drawLine(from, fromV, to, toV) {
            if (to === from) { if (to >= 0) setValue(to, toV); return; }
            const step = to > from ? 1 : -1;
            for (let index = from + step; index !== to + step; index += step) {
                setValue(index, fromV + (toV - fromV) * ((index - from) / (to - from)));
            }
        }

        function beginDraw(game, point) {
            const index = indexFor(game, point.u);
            const last = highestSet(local);
            if (index > last + 1) drawLine(last, last >= 0 ? local[last] : anchorValue(game), index, point.v);
            else setValue(index, point.v);
            drag.lastIndex = index;
            drag.lastV = clamp01(point.v);
        }

        function continueDraw(game, point) {
            const index = indexFor(game, point.u);
            drawLine(drag.lastIndex, drag.lastV, index, point.v);
            drag.lastIndex = index;
            drag.lastV = clamp01(point.v);
        }

        /** Zieht einen Steuerpunkt senkrecht. Die Werte bis zu den Nachbarstellen ziehen linear mit, die Nachbarstellen bleiben stehen. */
        function moveHandle(point) {
            const { index, base, controls } = drag;
            const target = clamp01(point.v + drag.offset);
            const delta = target - base[index];
            const position = controls.indexOf(index);
            const previous = position > 0 ? controls[position - 1] : -1;
            const next = position < controls.length - 1 ? controls[position + 1] : null;
            setValue(index, target);
            for (let i = previous + 1; i < index; i++) {
                if (typeof base[i] === 'number') setValue(i, base[i] + delta * ((i - previous) / (index - previous)));
            }
            if (next !== null) {
                for (let i = index + 1; i < next; i++) {
                    if (typeof base[i] === 'number') setValue(i, base[i] + delta * ((next - i) / (next - index)));
                }
            }
        }

        function setHover(index) {
            if (hover === index) return;
            hover = index;
            onChange();
        }

        function handleRadius(event) {
            return event.pointerType === 'touch' ? HANDLE_RADIUS_TOUCH : HANDLE_RADIUS_MOUSE;
        }

        function endDrag() {
            if (!drag) return;
            if (flushTimer) clearTimeout(flushTimer);
            flush();
            drag = null;
            if (releaseTimer) clearTimeout(releaseTimer);
            releaseTimer = setTimeout(() => { if (!drag) { local = null; onChange(); } }, RELEASE_MS);
            onChange();
        }

        canvas.addEventListener('pointerdown', event => {
            const game = getGame();
            if (!game || !canEdit() || (event.pointerType === 'mouse' && event.button !== 0)) return;
            event.preventDefault();
            if (releaseTimer) clearTimeout(releaseTimer);
            const point = chart.locate(event);
            local = copyDrawing(game);
            const handle = chart.nearestHandle(game, local, point, handleRadius(event));
            drag = handle !== null
                ? { mode: 'handle', index: handle, offset: local[handle] - point.v, base: local.slice(), controls: controlIndices(local.length) }   // Offset: der Punkt springt beim Anfassen nicht
                : { mode: 'draw', lastIndex: 0, lastV: 0 };
            startPending = true;
            canvas.setPointerCapture(event.pointerId);
            if (drag.mode === 'draw') beginDraw(game, point);
            hover = null;
            onChange();
        });

        canvas.addEventListener('pointermove', event => {
            const game = getGame();
            if (!game) return;
            if (!drag) {
                if (!canEdit()) return;
                const values = local || getDrawing();
                const handle = event.pointerType === 'touch' ? null : chart.nearestHandle(game, values, chart.locate(event), handleRadius(event));
                canvas.style.cursor = handle !== null ? 'ns-resize' : 'crosshair';
                setHover(handle);
                return;
            }
            event.preventDefault();
            const point = chart.locate(event);
            if (drag.mode === 'handle') moveHandle(point);
            else continueDraw(game, point);
            onChange();
        });

        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => canvas.addEventListener(name, endDrag));
        canvas.addEventListener('pointerleave', () => { if (!drag) setHover(null); });

        return {
            current: () => local || getDrawing(),
            activeHandle: () => (drag && drag.mode === 'handle' ? drag.index : hover),
            onServerView() {
                if (!drag && local && sameValues(local, getDrawing())) {
                    if (releaseTimer) clearTimeout(releaseTimer);
                    local = null;
                }
            },
            refresh() {
                canvas.style.touchAction = canEdit() ? 'none' : 'auto';
                if (!canEdit()) {
                    if (drag) endDrag();
                    hover = null;
                    canvas.style.cursor = 'default';
                } else if (!drag) {
                    canvas.style.cursor = 'crosshair';
                }
            },
            reset() {
                if (flushTimer) clearTimeout(flushTimer);
                flushTimer = null;
                pending = {};
                drag = null;
                local = null;
                hover = null;
            },
            setOnChange(callback) { onChange = callback; }
        };
    }

    function describeResult(game, result) {
        if (!result) return 'keine Zeichnung';
        const unit = game.unit ? ` ${game.unit}` : '';
        return `Abweichung ${formatNumber(result.deviationPct, 2)} % (im Schnitt ${formatNumber(result.mae, 2)}${unit})`;
    }

    /** Legende: Teamfarbe, Teamname und Status bzw. Abweichung. Markiert das Team mit der kleinsten Abweichung. */
    function renderDiagramLegend(container, state, game) {
        container.replaceChildren();
        if (!game || game.phase === 'IDLE') return;
        Object.keys(game.scores || {}).forEach(team => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; align-items:center; gap:10px; margin:6px 0; justify-content:center; flex-wrap:wrap;';
            const color = state.teams && state.teams[team] ? state.teams[team].color : '#ffffff';
            const swatch = document.createElement('span');
            swatch.style.cssText = `display:inline-block; width:28px; height:6px; border-radius:3px; background:${color};`;
            const text = document.createElement('span');
            // Beim Zeichnen steht nur der Teamname, nach dem Aufdecken die Abweichung
            const status = game.results ? `: ${describeResult(game, game.results[team])}` : '';
            text.textContent = `${team}${status}${game.closestTeam === team ? ' (näher dran)' : ''}`;
            if (game.closestTeam === team) text.style.fontWeight = 'bold';
            row.append(swatch, text);
            container.appendChild(row);
        });
        if (game.results && !game.closestTeam) {
            const tie = document.createElement('div');
            tie.textContent = 'Kein eindeutiger Sieger.';
            tie.style.textAlign = 'center';
            container.appendChild(tie);
        }
    }

    function getTeamColors(state) {
        return Object.fromEntries(Object.entries(state.teams || {}).map(([team, info]) => [team, info.color]));
    }

    window.Spielshow = window.Spielshow || {};
    Object.assign(window.Spielshow, { createDiagramChart, createDiagramEditor, renderDiagramLegend, getTeamColors });
}());
