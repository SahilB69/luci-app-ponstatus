'use strict';
'require view';
'require poll';
'require ponstatus.api as api';

var POLL_SECONDS = 10;
var STALE_AFTER = 30;
var RANK = { na: 0, ok: 1, warn: 2, crit: 3 };
var TINT = {
	ok: 'rgba(46, 157, 87, .38)',
	warn: 'rgba(224, 138, 0, .38)',
	crit: 'rgba(210, 60, 60, .38)',
	na: 'rgba(128, 128, 128, .22)'
};

function icon(paths) {
	return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
		'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
		paths + '</svg>';
}

var METRICS = [
	{
		id: 'rx_power',
		title: _('Rx power'),
		hint: _('Optical power received from the OLT'),
		unit: 'dBm',
		dec: 2,
		min: -35,
		max: -5,
		icon: icon('<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>'),
		none: { level: 'crit', label: _('No light') },
		zones: [
			[ -Infinity, -30.5, 'crit', _('Too low') ],
			[ -30.5, -28.5, 'warn', _('Low') ],
			[ -28.5, -8, 'ok', _('Good') ],
			[ -8, Infinity, 'crit', _('Too high') ]
		]
	},
	{
		id: 'tx_power',
		title: _('Tx power'),
		hint: _('Optical power sent to the OLT'),
		unit: 'dBm',
		dec: 2,
		min: -2,
		max: 8,
		icon: icon('<path d="M12 20V9m0 0-4 4m4-4 4 4M5 4h14"/>'),
		none: { level: 'crit', label: _('Off') },
		zones: [
			[ -Infinity, 0.5, 'crit', _('Too low') ],
			[ 0.5, 5, 'ok', _('Good') ],
			[ 5, Infinity, 'crit', _('Too high') ]
		]
	},
	{
		id: 'temperature',
		title: _('Temperature'),
		hint: _('Optical transceiver module'),
		unit: '°C',
		dec: 1,
		min: 0,
		max: 100,
		icon: icon('<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/>'),
		zones: [
			[ -Infinity, -10, 'warn', _('Cold') ],
			[ -10, 70, 'ok', _('Normal') ],
			[ 70, 85, 'warn', _('Warm') ],
			[ 85, Infinity, 'crit', _('Hot') ]
		]
	},
	{
		id: 'voltage',
		title: _('Supply voltage'),
		hint: _('Transceiver supply rail'),
		unit: 'V',
		dec: 3,
		min: 3.0,
		max: 3.6,
		icon: icon('<path d="M13 3 5 13h6l-1 8 8-10h-6z"/>'),
		zones: [
			[ -Infinity, 3.0, 'crit', _('Too low') ],
			[ 3.0, 3.1, 'warn', _('Low') ],
			[ 3.1, 3.5, 'ok', _('Good') ],
			[ 3.5, 3.6, 'warn', _('High') ],
			[ 3.6, Infinity, 'crit', _('Too high') ]
		]
	},
	{
		id: 'bias_current',
		title: _('Tx bias current'),
		hint: _('Laser diode bias'),
		unit: 'mA',
		dec: 1,
		min: 0,
		max: 40,
		icon: icon('<path d="M3 12h4l2-6 4 12 2-6h6"/>'),
		zones: [
			[ -Infinity, Infinity, 'na', '' ]
		]
	}
];

var CSS = [
	'.pon {',
	'  --pon-ok: #2e9d57;',
	'  --pon-warn: #e08a00;',
	'  --pon-crit: #d23c3c;',
	'  --pon-na: #8a8f98;',
	'  --pon-line: var(--border-color-medium, rgba(128, 128, 128, .28));',
	'  --pon-surface: var(--background-color-low, rgba(128, 128, 128, .06));',
	'  --pon-marker-ring: var(--background-color-high, #fff);',
	'}',
	'.pon-head {',
	'  display: flex;',
	'  flex-wrap: wrap;',
	'  align-items: center;',
	'  gap: .65em 1em;',
	'  margin: .6em 0 1.2em;',
	'}',
	'.pon-head .pon-grow { flex: 1; min-width: 8em; }',
	'.pon-pill {',
	'  display: inline-flex;',
	'  align-items: center;',
	'  gap: .5em;',
	'  padding: .3em .9em;',
	'  border-radius: 99px;',
	'  font-weight: 600;',
	'  color: #fff;',
	'  background: var(--pon-na);',
	'  transition: background .25s ease;',
	'}',
	'.pon-pill i {',
	'  width: .55em;',
	'  height: .55em;',
	'  border-radius: 50%;',
	'  background: #fff;',
	'  opacity: .85;',
	'}',
	'.pon-pill.ok { background: var(--pon-ok); }',
	'.pon-pill.warn { background: var(--pon-warn); }',
	'.pon-pill.crit { background: var(--pon-crit); }',
	'.pon-updated { opacity: .72; font-variant-numeric: tabular-nums; }',
	'.pon-note {',
	'  margin: 0 0 1.15em;',
	'  padding: .75em 1em;',
	'  border-radius: 8px;',
	'  border: 1px solid var(--pon-warn);',
	'  background: rgba(224, 138, 0, .12);',
	'}',
	'.pon-note.crit {',
	'  border-color: var(--pon-crit);',
	'  background: rgba(210, 60, 60, .12);',
	'}',
	'.pon-grid {',
	'  display: grid;',
	'  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));',
	'  gap: 14px;',
	'}',
	'.pon-card {',
	'  border: 1px solid var(--pon-line);',
	'  border-radius: 10px;',
	'  padding: 14px 16px 12px;',
	'  background: var(--pon-surface);',
	'  transition: opacity .25s ease, border-color .25s ease;',
	'}',
	'.pon-top { display: flex; align-items: center; gap: .5em; }',
	'.pon-ico { display: inline-flex; opacity: .65; flex-shrink: 0; }',
	'.pon-title { font-weight: 600; flex: 1; }',
	'.pon-chip {',
	'  font-size: .75em;',
	'  font-weight: 600;',
	'  padding: .15em .6em;',
	'  border-radius: 99px;',
	'  color: var(--pon-na);',
	'  background: rgba(128, 128, 128, .16);',
	'  white-space: nowrap;',
	'}',
	'.pon-chip:empty { display: none; }',
	'.pon-value { margin: .4em 0 .1em; line-height: 1.15; white-space: nowrap; }',
	'.pon-num { font-size: 1.9em; font-weight: 700; font-variant-numeric: tabular-nums; }',
	'.pon-unit { font-size: .9em; opacity: .65; margin-left: .3em; }',
	'.pon-bar { position: relative; height: 6px; border-radius: 3px; margin: .9em 0 .35em; }',
	'.pon-mark {',
	'  position: absolute;',
	'  top: 50%;',
	'  width: 14px;',
	'  height: 14px;',
	'  margin: -7px 0 0 -7px;',
	'  border-radius: 50%;',
	'  background: var(--pon-na);',
	'  border: 2px solid var(--pon-marker-ring);',
	'  box-shadow: 0 0 0 1px rgba(0, 0, 0, .28);',
	'  transition: left .45s ease, background .25s ease;',
	'}',
	'.pon-scale {',
	'  display: flex;',
	'  justify-content: space-between;',
	'  font-size: .72em;',
	'  opacity: .58;',
	'  font-variant-numeric: tabular-nums;',
	'}',
	'.pon-hint { font-size: .8em; opacity: .62; margin-top: .5em; }',
	'.lvl-ok .pon-num { color: var(--pon-ok); }',
	'.lvl-warn .pon-num { color: var(--pon-warn); }',
	'.lvl-crit .pon-num { color: var(--pon-crit); }',
	'.lvl-ok .pon-mark { background: var(--pon-ok); }',
	'.lvl-warn .pon-mark { background: var(--pon-warn); }',
	'.lvl-crit .pon-mark { background: var(--pon-crit); }',
	'.lvl-ok .pon-chip { color: var(--pon-ok); background: rgba(46, 157, 87, .15); }',
	'.lvl-warn .pon-chip { color: var(--pon-warn); background: rgba(224, 138, 0, .15); }',
	'.lvl-crit .pon-chip { color: var(--pon-crit); background: rgba(210, 60, 60, .15); }',
	'.pon-grid.stale .pon-card { opacity: .58; }',
	'.pon-card.loading .pon-num { opacity: .25; animation: pon-pulse 1.2s ease-in-out infinite; }',
	'.pon-grid.offline .pon-card.loading .pon-num { animation: none; }',
	'@keyframes pon-pulse { 50% { opacity: .6; } }',
	'@media (prefers-reduced-motion: reduce) {',
	'  .pon * { animation: none !important; transition: none !important; }',
	'}'
].join('\n');

function isFiniteNumber(v) {
	return typeof v === 'number' && isFinite(v);
}

function clampPct(m, v) {
	return Math.max(0, Math.min(100, (v - m.min) / (m.max - m.min) * 100));
}

function classify(m, v) {
	if (v === null)
		return m.none || { level: 'na', label: '' };
	for (var i = 0; i < m.zones.length; i++) {
		if (v >= m.zones[i][0] && v < m.zones[i][1])
			return { level: m.zones[i][2], label: m.zones[i][3] };
	}
	return { level: 'na', label: '' };
}

function trackGradient(m) {
	var stops = [];
	for (var i = 0; i < m.zones.length; i++) {
		var z = m.zones[i];
		var a = clampPct(m, z[0]);
		var b = clampPct(m, z[1]);
		if (b > a)
			stops.push(TINT[z[2]] + ' ' + a + '% ' + b + '%');
	}
	return 'linear-gradient(90deg, ' + stops.join(', ') + ')';
}

function setText(node, text) {
	if (node.textContent !== text)
		node.textContent = text;
}

function setClass(node, cls) {
	if (node.className !== cls)
		node.className = cls;
}

function formatAge(seconds) {
	var s = Math.max(0, Math.round(seconds));
	if (s < 60)
		return _('%d s').format(s);
	return _('%d min %d s').format(Math.floor(s / 60), s % 60);
}

return view.extend({
	render: function () {
		var last = null;
		var busy = null;
		var worst = 'na';

		var pillText = E('span');
		var pill = E('span', { 'class': 'pon-pill', 'role': 'status', 'aria-live': 'polite' }, [
			E('i', { 'aria-hidden': 'true' }),
			pillText
		]);
		var updated = E('span', { 'class': 'pon-updated' });
		var note = E('div', { 'class': 'pon-note', 'role': 'alert' });
		var grid = E('div', { 'class': 'pon-grid' });
		var button = E('button', {
			'class': 'cbi-button cbi-button-action',
			'type': 'button',
			'click': function () { return update(true); }
		}, _('Refresh'));
		note.hidden = true;

		var cards = METRICS.map(function (m) {
			var r = {
				metric: m,
				card: E('div', { 'class': 'pon-card loading', 'role': 'group', 'aria-label': m.title }),
				num: E('span', { 'class': 'pon-num' }, '--'),
				unit: E('span', { 'class': 'pon-unit' }, m.unit),
				chip: E('span', { 'class': 'pon-chip' }),
				mark: E('div', { 'class': 'pon-mark' }),
				bar: E('div', { 'class': 'pon-bar', 'title': m.min + ' – ' + m.max + ' ' + m.unit })
			};
			var ico = E('span', { 'class': 'pon-ico' });
			ico.innerHTML = m.icon;
			r.bar.style.background = trackGradient(m);
			r.bar.appendChild(r.mark);
			r.mark.hidden = true;

			r.card.appendChild(E('div', { 'class': 'pon-top' }, [ ico, E('span', { 'class': 'pon-title' }, m.title), r.chip ]));
			r.card.appendChild(E('div', { 'class': 'pon-value' }, [ r.num, r.unit ]));
			r.card.appendChild(r.bar);
			r.card.appendChild(E('div', { 'class': 'pon-scale' }, [ E('span', String(m.min)), E('span', String(m.max)) ]));
			r.card.appendChild(E('div', { 'class': 'pon-hint' }, m.hint));
			grid.appendChild(r.card);
			return r;
		});

		function paintCard(r, v) {
			var m = r.metric;
			if (v === undefined) {
				setClass(r.card, 'pon-card loading');
				setText(r.num, '--');
				setText(r.chip, '');
				r.unit.hidden = false;
				r.mark.hidden = true;
				return 'na';
			}

			if (v !== null && !isFiniteNumber(v))
				v = null;

			var c = classify(m, v);
			setClass(r.card, 'pon-card lvl-' + c.level);
			setText(r.num, v === null ? (c.label || '--') : v.toFixed(m.dec));
			r.unit.hidden = (v === null);
			setText(r.chip, v === null ? '' : c.label);
			r.mark.hidden = (v === null);
			if (v !== null)
				r.mark.style.left = clampPct(m, v) + '%';
			return c.level;
		}

		function showNote(level, code) {
			var nodes = [ api.describe(code) ];
			if (api.fixableInSettings(code)) {
				nodes.push(' ', E('a', { 'href': L.url('admin/status/ponstatus/settings') }, _('Open settings')));
			}
			setClass(note, 'pon-note ' + level);
			note.hidden = false;
			while (note.firstChild)
				note.removeChild(note.firstChild);
			nodes.forEach(function (n) {
				note.appendChild(typeof n === 'string' ? document.createTextNode(n) : n);
			});
		}

		function paintStatus() {
			var d = last && last.d;
			var ok = !!(d && d.ok);
			var pending = !!(d && d.pending) || !d;
			var age = ok ? ((isFiniteNumber(d.age) ? d.age : 0) + (Date.now() - last.at) / 1000) : 0;
			var stale = ok && age > STALE_AFTER;

			setClass(grid, 'pon-grid' + (stale ? ' stale' : '') + (!ok && !pending ? ' offline' : ''));

			if (ok && !stale) {
				var pillLevel = (worst === 'na') ? 'ok' : worst;
				setClass(pill, 'pon-pill ' + pillLevel);
				setText(pillText, {
					ok: _('Healthy'),
					warn: _('Warning'),
					crit: _('Critical'),
					na: _('Healthy')
				}[worst] || _('Healthy'));
			} else if (ok) {
				setClass(pill, 'pon-pill');
				setText(pillText, _('Stale'));
			} else if (pending) {
				setClass(pill, 'pon-pill');
				setText(pillText, _('Reading…'));
			} else {
				setClass(pill, 'pon-pill crit');
				setText(pillText, _('Offline'));
			}

			setText(updated, ok
				? _('Updated %s ago').format(formatAge(age))
				: (pending ? _('Contacting the ONT…') : _('Last attempt failed')));
		}

		function paintAll() {
			var d = last && last.d;
			var ok = !!(d && d.ok);
			worst = 'na';

			cards.forEach(function (r) {
				var lvl = paintCard(r, ok ? d[r.metric.id] : undefined);
				if (RANK[lvl] > RANK[worst])
					worst = lvl;
			});

			paintStatus();
			if (d && d.error)
				showNote(ok ? 'warn' : 'crit', d.error);
			else if (d && d.pending && ok)
				showNote('warn', 'pending');
			else
				note.hidden = true;
		}

		function update(force) {
			if (busy)
				return busy;
			if (document.hidden && !force)
				return Promise.resolve();
			if (force) {
				button.disabled = true;
				setText(button, _('Refreshing…'));
			}

			function finish(d) {
				/* Preserve existing good telemetry if a manual refresh timed out while pending. */
				if (d && d.pending && last && last.d && last.d.ok) {
					last = { d: Object.assign({}, last.d, { pending: true }), at: last.at };
				} else {
					last = { d: d, at: Date.now() };
				}
				busy = null;
				button.disabled = false;
				setText(button, _('Refresh'));
				paintAll();
			}

			busy = api.read(force).then(finish, function () {
				finish({ ok: false, error: 'backend' });
			});
			return busy;
		}

		paintAll();
		update(false);

		poll.add(function () { return update(false); }, POLL_SECONDS);
		var ticker = window.setInterval(function () {
			if (!document.hidden)
				paintStatus();
		}, 1000);
		window.addEventListener('pagehide', function () { window.clearInterval(ticker); });
		document.addEventListener('visibilitychange', function () {
			if (!document.hidden) {
				paintStatus();
				update(false);
			}
		});

		return E('div', { 'class': 'cbi-map pon' }, [
			E('style', CSS),
			E('h2', { 'name': 'content' }, _('PON Module Status')),
			E('div', { 'class': 'cbi-map-descr' }, _('Live optical transceiver readings from the connected ZTE ONT.')),
			E('div', { 'class': 'pon-head' }, [
				pill,
				E('span', { 'class': 'pon-grow' }, updated),
				button
			]),
			note,
			grid
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
