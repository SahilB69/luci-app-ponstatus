'use strict';
'require view';
'require poll';
'require ponstatus.api as api';

var POLL_SECONDS = 10;
var STALE_AFTER = 30;
var RANK = { na: 0, ok: 1, warn: 2, crit: 3 };
var TINT = {
	ok: 'rgba(34, 197, 94, .32)',
	warn: 'rgba(245, 158, 11, .34)',
	crit: 'rgba(244, 63, 94, .34)',
	na: 'rgba(148, 163, 184, .2)'
};

function icon(paths) {
	return '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" ' +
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
		hint: _('Optical power received from the OLT'),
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
		hint: _('Optical power sent to the OLT'),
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
		hint: _('Optical transceiver module'),
		unit: '°C',
		dec: 1,
		min: 0,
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
		hint: _('Transceiver supply rail'),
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
		hint: _('Laser diode bias'),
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
	'  --pon-text-sec: #e2e8f0;',
	'  --pon-muted: #94a3b8;',
	'  --pon-subtle: #64748b;',
	'  --pon-surface: rgba(15, 23, 42, .42);',
	'  --pon-pill-bg: rgba(255, 255, 255, .06);',
	'  --pon-line: rgba(255, 255, 255, .12);',
	'  --pon-line-hover: rgba(255, 255, 255, .22);',
	'  --pon-line-soft: rgba(255, 255, 255, .07);',
	'  --pon-marker-ring: #0f172a;',
	'  --pon-accent: #38bdf8;',
	'  --pon-accent-bg: rgba(56, 189, 248, .13);',
	'  --pon-accent-border: rgba(56, 189, 248, .34);',
	'  --pon-ok: #4ade80;',
	'  --pon-ok-bg: rgba(74, 222, 128, .13);',
	'  --pon-warn: #fbbf24;',
	'  --pon-warn-bg: rgba(251, 191, 36, .13);',
	'  --pon-crit: #f43f5e;',
	'  --pon-crit-bg: rgba(244, 63, 94, .13);',
	'  --pon-na: #94a3b8;',
	'  --pon-na-bg: rgba(148, 163, 184, .12);',
	'}',
	'.pon.pon-light {',
	'  --pon-text: #0f172a;',
	'  --pon-text-sec: #1e293b;',
	'  --pon-muted: #475569;',
	'  --pon-subtle: #64748b;',
	'  --pon-surface: #ffffff;',
	'  --pon-pill-bg: #f8fafc;',
	'  --pon-line: #e2e8f0;',
	'  --pon-line-hover: #cbd5e1;',
	'  --pon-line-soft: #f1f5f9;',
	'  --pon-marker-ring: #ffffff;',
	'  --pon-accent: #0284c7;',
	'  --pon-accent-bg: rgba(2, 132, 199, .09);',
	'  --pon-accent-border: rgba(2, 132, 199, .28);',
	'  --pon-ok: #16a34a;',
	'  --pon-ok-bg: rgba(22, 163, 74, .1);',
	'  --pon-warn: #d97706;',
	'  --pon-warn-bg: rgba(217, 119, 6, .1);',
	'  --pon-crit: #dc2626;',
	'  --pon-crit-bg: rgba(220, 38, 38, .1);',
	'  --pon-na: #64748b;',
	'  --pon-na-bg: #f1f5f9;',
	'}',
	'.pon-title-bar {',
	'  display: flex;',
	'  justify-content: space-between;',
	'  align-items: center;',
	'  flex-wrap: wrap;',
	'  gap: 8px 14px;',
	'  padding-bottom: 12px;',
	'  margin-bottom: 14px;',
	'  border-bottom: 1px solid var(--pon-line-soft);',
	'}',
	'.pon-title-bar h2 {',
	'  margin: 0;',
	'  font-size: 22px;',
	'  font-weight: 700;',
	'  color: var(--pon-text);',
	'  display: inline-flex;',
	'  align-items: center;',
	'  gap: 10px;',
	'}',
	'.pon-badge {',
	'  font-size: 12px;',
	'  font-weight: 600;',
	'  color: var(--pon-accent);',
	'  background: var(--pon-accent-bg);',
	'  border: 1px solid var(--pon-accent-border);',
	'  padding: 3px 9px;',
	'  border-radius: var(--pon-radius-md);',
	'  line-height: 1.4;',
	'}',
	'.pon-descr { font-size: 13px; color: var(--pon-muted); margin-top: 2px; }',
	'.pon-head {',
	'  display: flex;',
	'  flex-wrap: wrap;',
	'  align-items: center;',
	'  gap: 10px 12px;',
	'  margin-bottom: 16px;',
	'}',
	'.pon-head .pon-grow { flex: 1; min-width: 10em; }',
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
	'.pon-btn-primary { background: #0284c7 !important; border: 1px solid #0369a1 !important; color: #fff !important; }',
	'.pon-btn-primary:hover:not(:disabled) { background: #0369a1 !important; }',
	'.pon-btn-neutral { background: var(--pon-pill-bg) !important; border: 1px solid var(--pon-line) !important; color: var(--pon-text-sec) !important; }',
	'.pon-btn-neutral:hover { border-color: var(--pon-line-hover) !important; }',
	'.pon-btn:disabled { opacity: .55; cursor: not-allowed; }',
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
	'.pon-summary {',
	'  display: grid;',
	'  grid-template-columns: repeat(3, minmax(0, 1fr));',
	'  gap: 14px;',
	'  margin-bottom: 16px;',
	'}',
	'.pon-sum-card {',
	'  background: var(--pon-surface);',
	'  border: 1px solid var(--pon-line);',
	'  border-radius: var(--pon-radius-lg);',
	'  padding: 12px 16px;',
	'  display: flex;',
	'  align-items: center;',
	'  justify-content: space-between;',
	'  gap: 12px;',
	'}',
	'.pon-sum-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: var(--pon-muted); }',
	'.pon-sum-sub { font-size: 11.5px; color: var(--pon-subtle); margin-top: 2px; }',
	'.pon-sum-val { font-size: 15px; font-weight: 700; font-family: var(--pon-mono); color: var(--pon-text); text-align: right; font-variant-numeric: tabular-nums; }',
	'.pon-sum-val.ok { color: var(--pon-ok); }',
	'.pon-sum-val.warn { color: var(--pon-warn); }',
	'.pon-sum-val.crit { color: var(--pon-crit); }',
	'.pon-sum-val.accent { color: var(--pon-accent); }',
	'.pon-grid {',
	'  display: grid;',
	'  grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));',
	'  gap: 14px;',
	'}',
	'.pon-card {',
	'  border: 1px solid var(--pon-line);',
	'  border-radius: var(--pon-radius-lg);',
	'  padding: 15px 16px 14px;',
	'  background: var(--pon-surface);',
	'  transition: opacity .25s ease, border-color .2s ease;',
	'}',
	'.pon-card:hover { border-color: var(--pon-line-hover); }',
	'.pon-top { display: flex; align-items: center; gap: 10px; }',
	'.pon-ico {',
	'  width: 36px;',
	'  height: 36px;',
	'  border-radius: 9px;',
	'  display: inline-flex;',
	'  align-items: center;',
	'  justify-content: center;',
	'  flex-shrink: 0;',
	'  color: var(--pon-na);',
	'  background: var(--pon-na-bg);',
	'  border: 1px solid var(--pon-line);',
	'}',
	'.pon-title { font-size: 13.5px; font-weight: 600; color: var(--pon-text); flex: 1; }',
	'.pon-chip {',
	'  font-size: 11px;',
	'  font-weight: 700;',
	'  padding: 2px 8px;',
	'  border-radius: var(--pon-radius-md);',
	'  color: var(--pon-na);',
	'  background: var(--pon-na-bg);',
	'  white-space: nowrap;',
	'}',
	'.pon-chip:empty { display: none; }',
	'.pon-value { margin: 14px 0 4px; line-height: 1.15; white-space: nowrap; }',
	'.pon-num { font-size: 24px; font-weight: 700; color: var(--pon-text); font-family: var(--pon-mono); font-variant-numeric: tabular-nums; }',
	'.pon-unit { font-size: 12.5px; color: var(--pon-muted); margin-left: 5px; font-weight: 600; }',
	'.pon-bar { position: relative; height: 7px; border-radius: 99px; margin: 12px 0 6px; }',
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
	'  transition: left .4s ease, background .2s ease;',
	'}',
	'.pon-scale {',
	'  display: flex;',
	'  justify-content: space-between;',
	'  gap: 4px;',
	'  font-size: 10.5px;',
	'  color: var(--pon-subtle);',
	'  font-family: var(--pon-mono);',
	'  font-variant-numeric: tabular-nums;',
	'}',
	'.pon-scale-safe { color: var(--pon-muted); }',
	'.pon-hint { font-size: 12px; color: var(--pon-muted); margin-top: 8px; }',
	'.lvl-ok .pon-num { color: var(--pon-ok); }',
	'.lvl-warn .pon-num { color: var(--pon-warn); }',
	'.lvl-crit .pon-num { color: var(--pon-crit); }',
	'.lvl-ok .pon-mark { background: var(--pon-ok); }',
	'.lvl-warn .pon-mark { background: var(--pon-warn); }',
	'.lvl-crit .pon-mark { background: var(--pon-crit); }',
	'.lvl-ok .pon-ico { color: var(--pon-ok); background: var(--pon-ok-bg); border-color: transparent; }',
	'.lvl-warn .pon-ico { color: var(--pon-warn); background: var(--pon-warn-bg); border-color: transparent; }',
	'.lvl-crit .pon-ico { color: var(--pon-crit); background: var(--pon-crit-bg); border-color: transparent; }',
	'.lvl-ok .pon-chip { color: var(--pon-ok); background: var(--pon-ok-bg); }',
	'.lvl-warn .pon-chip { color: var(--pon-warn); background: var(--pon-warn-bg); }',
	'.lvl-crit .pon-chip { color: var(--pon-crit); background: var(--pon-crit-bg); }',
	'.pon-grid.stale .pon-card { opacity: .6; }',
	'.pon-card.loading .pon-num { opacity: .3; animation: pon-pulse 1.2s ease-in-out infinite; }',
	'.pon-grid.offline .pon-card.loading .pon-num { animation: none; }',
	'@keyframes pon-pulse { 50% { opacity: .65; } }',
	'@media (max-width: 780px) { .pon-summary { grid-template-columns: 1fr; } }',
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
		var isDark = detectDarkTheme();

		var pillText = E('span');
		var pill = E('span', { 'class': 'pon-pill', 'role': 'status', 'aria-live': 'polite' }, [
			E('i', { 'aria-hidden': 'true' }),
			pillText
		]);
		var updated = E('span', { 'class': 'pon-updated' });
		var note = E('div', { 'class': 'pon-note', 'role': 'alert' });
		var grid = E('div', { 'class': 'pon-grid' });
		var button = E('button', {
			'class': 'btn pon-btn pon-btn-primary',
			'type': 'button',
			'click': function () { return update(true); }
		}, _('Refresh'));
		var settingsLink = E('a', {
			'class': 'btn pon-btn pon-btn-neutral',
			'href': L.url('admin/status/ponstatus/settings')
		}, _('Settings'));
		note.hidden = true;

		var sumLinkVal = E('div', { 'class': 'pon-sum-val' }, '--');
		var sumMarginVal = E('div', { 'class': 'pon-sum-val' }, '--');
		var sumHealthVal = E('div', { 'class': 'pon-sum-val' }, '--');

		var summary = E('div', { 'class': 'pon-summary' }, [
			E('div', { 'class': 'pon-sum-card' }, [
				E('div', {}, [
					E('div', { 'class': 'pon-sum-label' }, _('Optical Link')),
					E('div', { 'class': 'pon-sum-sub' }, _('Fiber Rx carrier'))
				]),
				sumLinkVal
			]),
			E('div', { 'class': 'pon-sum-card' }, [
				E('div', {}, [
					E('div', { 'class': 'pon-sum-label' }, _('Rx Budget Margin')),
					E('div', { 'class': 'pon-sum-sub' }, _('Above -28.5 dBm'))
				]),
				sumMarginVal
			]),
			E('div', { 'class': 'pon-sum-card' }, [
				E('div', {}, [
					E('div', { 'class': 'pon-sum-label' }, _('Module Health')),
					E('div', { 'class': 'pon-sum-sub' }, _('Transceiver status'))
				]),
				sumHealthVal
			])
		]);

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
			r.card.appendChild(E('div', { 'class': 'pon-scale' }, [
				E('span', String(m.min)),
				E('span', { 'class': 'pon-scale-safe' }, m.safeLabel),
				E('span', String(m.max))
			]));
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

		function paintSummary(d, ok, stale, pending) {
			if (!ok) {
				setText(sumLinkVal, pending ? '--' : _('Offline'));
				setClass(sumLinkVal, 'pon-sum-val' + (pending ? '' : ' crit'));
				setText(sumMarginVal, '--');
				setClass(sumMarginVal, 'pon-sum-val');
				setText(sumHealthVal, pending ? '--' : _('Offline'));
				setClass(sumHealthVal, 'pon-sum-val' + (pending ? '' : ' crit'));
				return;
			}

			var rx = isFiniteNumber(d.rx_power) ? d.rx_power : null;
			if (rx === null) {
				setText(sumLinkVal, _('No Light'));
				setClass(sumLinkVal, 'pon-sum-val crit');
				setText(sumMarginVal, '--');
				setClass(sumMarginVal, 'pon-sum-val');
			} else {
				var rxGood = (rx >= -28.5 && rx < -8);
				var rxWarn = (rx >= -30.5 && rx < -28.5);
				setText(sumLinkVal, rxGood ? _('Active') : (rx >= -8 ? _('Overload') : _('Degraded')));
				setClass(sumLinkVal, 'pon-sum-val ' + (rxGood ? 'ok' : (rxWarn ? 'warn' : 'crit')));
				var margin = rx - (-28.5);
				setText(sumMarginVal, (margin >= 0 ? '+' : '') + margin.toFixed(2) + ' dB');
				setClass(sumMarginVal, 'pon-sum-val ' + (rx >= -8 ? 'crit' : (margin >= 2 ? 'ok' : (margin >= 0 ? 'warn' : 'crit'))));
			}

			if (stale) {
				setText(sumHealthVal, _('Stale'));
				setClass(sumHealthVal, 'pon-sum-val warn');
			} else {
				var hLvl = (worst === 'na') ? 'ok' : worst;
				setText(sumHealthVal, { ok: _('Nominal'), warn: _('Warning'), crit: _('Critical'), na: _('Nominal') }[worst] || _('Nominal'));
				setClass(sumHealthVal, 'pon-sum-val ' + hLvl);
			}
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
			paintSummary(d, ok, stale, pending);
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
		var wasMounted = false;
		var ticker = window.setInterval(function () {
			if (typeof pill.isConnected === 'boolean') {
				if (pill.isConnected) {
					wasMounted = true;
				} else if (wasMounted) {
					window.clearInterval(ticker);
					return;
				}
			}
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

		return E('div', { 'class': 'cbi-map pon ' + (isDark ? 'pon-dark' : 'pon-light') }, [
			E('style', CSS),
			E('div', { 'class': 'pon-title-bar' }, [
				E('div', {}, [
					E('h2', { 'name': 'content' }, [
						_('PON Optical Status'),
						E('span', { 'class': 'pon-badge' }, 'GPON · ZTE ONT')
					]),
					E('div', { 'class': 'pon-descr' }, _('Live optical transceiver diagnostics from the connected ZTE ONT.'))
				])
			]),
			E('div', { 'class': 'pon-head' }, [
				pill,
				E('span', { 'class': 'pon-grow' }, updated),
				button,
				settingsLink
			]),
			note,
			summary,
			grid
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
