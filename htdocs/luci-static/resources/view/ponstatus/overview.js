'use strict';
'require view';
'require poll';
'require ponstatus.api as api';

var POLL_SECONDS = 10;
var STALE_AFTER = 30;
var RANK = { na: 0, ok: 1, warn: 2, crit: 3 };
var TINT = {
	ok: 'var(--pon-track-ok)',
	warn: 'var(--pon-track-warn)',
	crit: 'var(--pon-track-crit)',
	na: 'var(--pon-track-na)'
};

function icon(paths) {
	return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
		'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
		paths + '</svg>';
}

function detectDarkTheme() {
	try {
		if (typeof window === 'undefined' || typeof document === 'undefined')
			return true;
		if (window.getComputedStyle) {
			var nodes = [
				document.querySelector ? document.querySelector('.main-right') : null,
				document.querySelector ? document.querySelector('.main') : null,
				document.body,
				document.documentElement
			];
			for (var i = 0; i < nodes.length; i++) {
				if (!nodes[i]) continue;
				var bg = window.getComputedStyle(nodes[i]).backgroundColor;
				var m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
				if (m) {
					var alpha = (m[4] !== undefined) ? parseFloat(m[4]) : 1;
					if (alpha > 0.05) {
						var lum = (0.299 * parseInt(m[1], 10) + 0.587 * parseInt(m[2], 10) + 0.114 * parseInt(m[3], 10)) / 255;
						return lum < 0.5;
					}
				}
			}
		}
		if (window.matchMedia)
			return window.matchMedia('(prefers-color-scheme: dark)').matches;
	} catch (e) {}
	return true;
}

var METRICS = [
	{
		id: 'rx_power',
		title: _('Rx Power'),
		unit: 'dBm',
		dec: 2,
		min: -35,
		max: -5,
		safeLabel: '-28.5..-8',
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
		title: _('Tx Power'),
		unit: 'dBm',
		dec: 2,
		min: -2,
		max: 8,
		safeLabel: '0.5..5',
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
		unit: '°C',
		dec: 1,
		min: -10,
		max: 100,
		safeLabel: '-10..70',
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
		title: _('Supply Voltage'),
		unit: 'V',
		dec: 3,
		min: 3.0,
		max: 3.6,
		safeLabel: '3.1..3.5',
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
		title: _('Tx Bias Current'),
		unit: 'mA',
		dec: 1,
		min: 0,
		max: 40,
		safeLabel: '0..35',
		icon: icon('<path d="M3 12h4l2-6 4 12 2-6h6"/>'),
		zones: [
			[ -Infinity, 0.1, 'na', _('Idle') ],
			[ 0.1, 35, 'ok', _('Normal') ],
			[ 35, Infinity, 'warn', _('High') ]
		]
	}
];

var CSS = [
	'.pon {',
	'  --pon-font: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;',
	'  --pon-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
	'  --pon-radius-lg: 10px;',
	'  --pon-radius-md: 6px;',
	'  font-family: var(--pon-font);',
	'  margin-top: 8px;',
	'}',
	'.pon.pon-dark {',
	'  --pon-text: #f8fafc;',
	'  --pon-muted: #94a3b8;',
	'  --pon-subtle: #64748b;',
	'  --pon-surface: rgba(15, 23, 42, .42);',
	'  --pon-line: rgba(255, 255, 255, .12);',
	'  --pon-line-hover: rgba(255, 255, 255, .22);',
	'  --pon-line-soft: rgba(255, 255, 255, .07);',
	'  --pon-marker-ring: #0f172a;',
	'  --pon-accent: #2dd4bf;',
	'  --pon-btn-bg: #0d9488;',
	'  --pon-btn-border: #0f766e;',
	'  --pon-btn-hover: #0f766e;',
	'  --pon-ok: #5ec28b;',
	'  --pon-ok-bg: rgba(94, 194, 139, .12);',
	'  --pon-warn: #fbbf24;',
	'  --pon-warn-bg: rgba(251, 191, 36, .13);',
	'  --pon-warn-border: rgba(245, 158, 11, .35);',
	'  --pon-crit: #f43f5e;',
	'  --pon-crit-bg: rgba(244, 63, 94, .13);',
	'  --pon-crit-border: rgba(244, 63, 94, .4);',
	'  --pon-na: #94a3b8;',
	'  --pon-na-bg: rgba(148, 163, 184, .12);',
	'  --pon-track-ok: rgba(148, 163, 184, .22);',
	'  --pon-track-warn: rgba(245, 158, 11, .35);',
	'  --pon-track-crit: rgba(244, 63, 94, .35);',
	'  --pon-track-na: rgba(148, 163, 184, .14);',
	'}',
	'.pon.pon-light {',
	'  --pon-text: #0f172a;',
	'  --pon-muted: #475569;',
	'  --pon-subtle: #64748b;',
	'  --pon-surface: #ffffff;',
	'  --pon-line: #e2e8f0;',
	'  --pon-line-hover: #cbd5e1;',
	'  --pon-line-soft: #f1f5f9;',
	'  --pon-marker-ring: #ffffff;',
	'  --pon-accent: #0d9488;',
	'  --pon-btn-bg: #0d9488;',
	'  --pon-btn-border: #0f766e;',
	'  --pon-btn-hover: #0f766e;',
	'  --pon-ok: #1e8e5a;',
	'  --pon-ok-bg: rgba(30, 142, 90, .09);',
	'  --pon-warn: #d97706;',
	'  --pon-warn-bg: rgba(217, 119, 6, .1);',
	'  --pon-warn-border: rgba(217, 119, 6, .35);',
	'  --pon-crit: #dc2626;',
	'  --pon-crit-bg: rgba(220, 38, 38, .1);',
	'  --pon-crit-border: rgba(220, 38, 38, .35);',
	'  --pon-na: #64748b;',
	'  --pon-na-bg: #f1f5f9;',
	'  --pon-track-ok: rgba(15, 23, 42, .14);',
	'  --pon-track-warn: rgba(217, 119, 6, .32);',
	'  --pon-track-crit: rgba(220, 38, 38, .3);',
	'  --pon-track-na: rgba(15, 23, 42, .08);',
	'}',
	'.pon-title-bar { margin-bottom: 12px; }',
	'.pon-title-bar h2 { margin: 0; font-size: 20px; font-weight: 700; color: var(--pon-text); }',
	'.pon-head {',
	'  display: flex;',
	'  flex-wrap: wrap;',
	'  align-items: center;',
	'  gap: 10px 12px;',
	'  padding-bottom: 14px;',
	'  margin-bottom: 16px;',
	'  border-bottom: 1px solid var(--pon-line-soft);',
	'}',
	'.pon-head .pon-grow { flex: 1; min-width: 8em; }',
	'.pon-pill {',
	'  display: inline-flex;',
	'  align-items: center;',
	'  gap: 7px;',
	'  padding: 5px 12px;',
	'  border-radius: 99px;',
	'  font-size: 12px;',
	'  font-weight: 700;',
	'  letter-spacing: .3px;',
	'  color: var(--pon-na);',
	'  background: var(--pon-na-bg);',
	'  border: 1px solid var(--pon-line);',
	'  transition: background .2s ease, color .2s ease, border-color .2s ease;',
	'}',
	'.pon-pill i {',
	'  width: 7px;',
	'  height: 7px;',
	'  border-radius: 50%;',
	'  background: currentColor;',
	'}',
	'.pon-pill.ok { color: var(--pon-ok); background: var(--pon-ok-bg); border-color: transparent; }',
	'.pon-pill.warn { color: var(--pon-warn); background: var(--pon-warn-bg); border-color: transparent; }',
	'.pon-pill.crit { color: var(--pon-crit); background: var(--pon-crit-bg); border-color: transparent; }',
	'.pon-pill.reading i { animation: pon-pulse 1.1s ease-in-out infinite; }',
	'.pon-updated { font-size: 13px; color: var(--pon-muted); font-variant-numeric: tabular-nums; }',
	'.pon-btn {',
	'  margin: 0 !important;',
	'  padding: 0 12px !important;',
	'  height: 30px !important;',
	'  border-radius: var(--pon-radius-md) !important;',
	'  font-size: 12px !important;',
	'  font-weight: 600 !important;',
	'  display: inline-flex !important;',
	'  align-items: center;',
	'  justify-content: center;',
	'  gap: 6px;',
	'  cursor: pointer;',
	'  text-decoration: none !important;',
	'  box-sizing: border-box;',
	'  line-height: 1 !important;',
	'}',
	'.pon-btn-primary { background: var(--pon-btn-bg) !important; border: 1px solid var(--pon-btn-border) !important; color: #fff !important; }',
	'.pon-btn-primary:hover:not(:disabled) { background: var(--pon-btn-hover) !important; }',
	'.pon-btn:disabled { opacity: .55; cursor: not-allowed; }',
	'.pon-btn:focus-visible { outline: 2px solid var(--pon-accent); outline-offset: 2px; }',
	'.pon-note {',
	'  margin: 0 0 16px;',
	'  padding: 10px 14px;',
	'  border-radius: var(--pon-radius-md);',
	'  border: 1px solid var(--pon-warn);',
	'  background: var(--pon-warn-bg);',
	'  color: var(--pon-text);',
	'  font-size: 13px;',
	'}',
	'.pon-note.crit { border-color: var(--pon-crit); background: var(--pon-crit-bg); }',
	'.pon-note a { color: var(--pon-accent); font-weight: 600; }',
	'.pon-grid {',
	'  display: grid;',
	'  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));',
	'  gap: 12px;',
	'}',
	'.pon-card {',
	'  min-width: 0;',
	'  border: 1px solid var(--pon-line);',
	'  border-radius: var(--pon-radius-lg);',
	'  padding: 14px 16px;',
	'  background: var(--pon-surface);',
	'  transition: opacity .25s ease, border-color .2s ease;',
	'}',
	'.pon-card:hover { border-color: var(--pon-line-hover); }',
	'.pon-card.lvl-warn { border-color: var(--pon-warn-border); }',
	'.pon-card.lvl-crit { border-color: var(--pon-crit-border); }',
	'.pon-top { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; }',
	'.pon-ico {',
	'  display: inline-flex;',
	'  align-items: center;',
	'  justify-content: center;',
	'  flex-shrink: 0;',
	'  color: var(--pon-muted);',
	'}',
	'.pon-title { font-size: 13px; font-weight: 600; color: var(--pon-muted); flex: 1; overflow-wrap: break-word; }',
	'.pon-chip {',
	'  font-size: 11px;',
	'  font-weight: 600;',
	'  padding: 2px 7px;',
	'  border-radius: var(--pon-radius-md);',
	'  color: var(--pon-na);',
	'  background: var(--pon-na-bg);',
	'  white-space: nowrap;',
	'}',
	'.pon-chip:empty { display: none; }',
	'.pon-value { margin: 10px 0 10px; line-height: 1.15; white-space: nowrap; }',
	'.pon-num { font-size: 24px; font-weight: 700; color: var(--pon-text); font-family: var(--pon-mono); font-variant-numeric: tabular-nums; }',
	'.pon-unit { font-size: 12.5px; color: var(--pon-muted); margin-left: 5px; font-weight: 500; }',
	'.pon-bar { position: relative; height: 4px; border-radius: 99px; margin: 0 0 5px; }',
	'.pon-mark {',
	'  position: absolute;',
	'  top: 50%;',
	'  width: 10px;',
	'  height: 10px;',
	'  margin: -5px 0 0 -5px;',
	'  border-radius: 50%;',
	'  background: var(--pon-na);',
	'  border: 2px solid var(--pon-marker-ring);',
	'  box-shadow: 0 0 0 1px rgba(0, 0, 0, .2);',
	'  transition: left .4s ease, background .2s ease;',
	'}',
	'.pon-scale {',
	'  display: flex;',
	'  justify-content: space-between;',
	'  font-size: 10.5px;',
	'  color: var(--pon-subtle);',
	'  font-family: var(--pon-mono);',
	'  font-variant-numeric: tabular-nums;',
	'}',
	'.lvl-warn .pon-num { color: var(--pon-warn); }',
	'.lvl-crit .pon-num { color: var(--pon-crit); }',
	'.lvl-ok .pon-mark { background: var(--pon-accent); }',
	'.lvl-warn .pon-mark { background: var(--pon-warn); }',
	'.lvl-crit .pon-mark { background: var(--pon-crit); }',
	'.lvl-warn .pon-ico { color: var(--pon-warn); }',
	'.lvl-crit .pon-ico { color: var(--pon-crit); }',
	'.lvl-ok .pon-chip { color: var(--pon-ok); background: var(--pon-ok-bg); }',
	'.lvl-warn .pon-chip { color: var(--pon-warn); background: var(--pon-warn-bg); }',
	'.lvl-crit .pon-chip { color: var(--pon-crit); background: var(--pon-crit-bg); }',
	'.pon-grid.stale .pon-card { opacity: .6; }',
	'.pon-card.loading .pon-num { opacity: .3; animation: pon-pulse 1.2s ease-in-out infinite; }',
	'.pon-grid.offline .pon-card.loading .pon-num { animation: none; }',
	'@keyframes pon-pulse { 50% { opacity: .65; } }',
	'@media (max-width: 480px) { .pon-grid { grid-template-columns: 1fr; } }',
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
		var pendingForce = false;
		var worst = 'na';
		var isDark = detectDarkTheme();

		var pillText = E('span');
		var pill = E('span', { 'class': 'pon-pill', 'role': 'status', 'aria-live': 'polite' }, [
			E('i', { 'aria-hidden': 'true' }),
			pillText
		]);
		var updated = E('span', { 'class': 'pon-updated pon-grow' });
		var note = E('div', { 'class': 'pon-note', 'role': 'alert' });
		var grid = E('div', { 'class': 'pon-grid' });
		var button = E('button', {
			'class': 'btn pon-btn pon-btn-primary',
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
				bar: E('div', { 'class': 'pon-bar', 'title': _('Safe: %s %s').format(m.safeLabel, m.unit) })
			};
			var ico = E('span', { 'class': 'pon-ico' });
			ico.innerHTML = m.icon;
			r.bar.style.background = trackGradient(m);
			r.bar.appendChild(r.mark);
			r.mark.hidden = true;

			r.card.appendChild(E('div', { 'class': 'pon-top' }, [ ico, E('span', { 'class': 'pon-title' }, m.title), r.chip ]));
			r.card.appendChild(E('div', { 'class': 'pon-value' }, [ r.num, r.unit ]));
			r.card.appendChild(r.bar);
			r.card.appendChild(E('div', { 'class': 'pon-scale' }, [
				E('span', String(m.min)),
				E('span', String(m.max))
			]));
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

			if (ok && d.error) {
				var errLvl = (worst === 'crit') ? 'crit' : 'warn';
				setClass(pill, 'pon-pill ' + errLvl);
				setText(pillText, errLvl === 'crit' ? _('Critical') : _('Warning'));
			} else if (ok && !stale) {
				var pillLevel = (worst === 'na') ? 'ok' : worst;
				setClass(pill, 'pon-pill ' + pillLevel);
				setText(pillText, {
					ok: _('Healthy'),
					warn: _('Warning'),
					crit: _('Critical'),
					na: _('Healthy')
				}[worst] || _('Healthy'));
			} else if (ok) {
				setClass(pill, 'pon-pill warn');
				setText(pillText, _('Stale'));
			} else if (pending) {
				setClass(pill, 'pon-pill reading');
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
			if (busy) {
				if (force) {
					pendingForce = true;
					button.disabled = true;
					setText(button, _('Refreshing…'));
				}
				return busy;
			}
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
				paintAll();
				if (pendingForce) {
					pendingForce = false;
					return update(true);
				}
				button.disabled = false;
				setText(button, _('Refresh'));
			}

			busy = api.read(force).then(finish, function () {
				finish({ ok: false, error: 'backend' });
			});
			return busy;
		}

		paintAll();
		update(false);

		poll.add(function () { return update(false); }, POLL_SECONDS);
		var wasMounted = false;
		var ticker = null;
		function teardown() {
			if (ticker !== null) {
				window.clearInterval(ticker);
				ticker = null;
			}
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('pagehide', teardown);
		}
		function checkMounted() {
			if (typeof pill.isConnected !== 'boolean')
				return true;
			if (pill.isConnected) {
				wasMounted = true;
				return true;
			}
			if (wasMounted) {
				teardown();
				return false;
			}
			return false;
		}
		ticker = window.setInterval(function () {
			if (!checkMounted())
				return;
			if (!document.hidden)
				paintStatus();
		}, 1000);
		function onVisibility() {
			if (!checkMounted())
				return;
			if (!document.hidden) {
				paintStatus();
				update(false);
			}
		}
		window.addEventListener('pagehide', teardown);
		document.addEventListener('visibilitychange', onVisibility);

		return E('div', { 'class': 'cbi-map pon ' + (isDark ? 'pon-dark' : 'pon-light') }, [
			E('style', CSS),
			E('div', { 'class': 'pon-title-bar' }, [
				E('h2', { 'name': 'content' }, _('PON Optical Status'))
			]),
			E('div', { 'class': 'pon-head' }, [
				pill,
				updated,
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
