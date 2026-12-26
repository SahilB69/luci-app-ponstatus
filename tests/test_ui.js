'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function makeNode(tag, attrs, children) {
	const node = {
		tagName: tag.toUpperCase(),
		attrs: attrs || {},
		children: [],
		style: {},
		hidden: false,
		disabled: false,
		_className: (attrs && attrs.class) || '',
		_textContent: '',
		_innerHTML: '',
		classList: {
			add(c) {
				const parts = new Set(node._className.split(/\s+/).filter(Boolean));
				parts.add(c);
				node._className = Array.from(parts).join(' ');
			}
		},
		appendChild(child) {
			if (child != null) node.children.push(child);
			return child;
		},
		removeChild(child) {
			const idx = node.children.indexOf(child);
			if (idx >= 0) node.children.splice(idx, 1);
		},
		get firstChild() {
			return node.children[0] || null;
		},
		get className() {
			return node._className;
		},
		set className(v) {
			node._className = String(v);
		},
		get textContent() {
			if (node.children.length === 0) return node._textContent;
			return node.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
		},
		set textContent(v) {
			node.children = [];
			node._textContent = String(v);
		},
		get innerHTML() {
			return node._innerHTML;
		},
		set innerHTML(v) {
			node._innerHTML = String(v);
		}
	};

	if (Array.isArray(children)) {
		children.forEach((c) => node.appendChild(typeof c === 'string' ? c : c));
	} else if (children != null) {
		node.appendChild(String(children));
	}
	return node;
}

function installGlobals(rpcResponseRef, notifications, pollCallbacks) {
	String.prototype.format = function () {
		const args = Array.prototype.slice.call(arguments);
		let i = 0;
		return this.replace(/%[sd]/g, () => String(args[i++]));
	};

	global._ = (s) => s;
	global.E = (tag, attrsOrChildren, maybeChildren) => {
		if (typeof attrsOrChildren === 'string' || Array.isArray(attrsOrChildren))
			return makeNode(tag, {}, attrsOrChildren);
		return makeNode(tag, attrsOrChildren || {}, maybeChildren);
	};
	global.L = {
		url: (p) => '/cgi-bin/luci/' + p
	};
	global.document = {
		hidden: false,
		_listeners: {},
		createTextNode: (t) => String(t),
		addEventListener: (ev, fn) => {
			(global.document._listeners[ev] = global.document._listeners[ev] || []).push(fn);
		},
		removeEventListener: (ev, fn) => {
			const list = global.document._listeners[ev];
			if (!list) return;
			const idx = list.indexOf(fn);
			if (idx >= 0) list.splice(idx, 1);
		}
	};
	global.window = {
		_listeners: {},
		_intervals: {},
		_nextInterval: 1,
		setInterval: (fn) => {
			const id = global.window._nextInterval++;
			global.window._intervals[id] = fn;
			return id;
		},
		clearInterval: (id) => {
			delete global.window._intervals[id];
		},
		addEventListener: (ev, fn) => {
			(global.window._listeners[ev] = global.window._listeners[ev] || []).push(fn);
		},
		removeEventListener: (ev, fn) => {
			const list = global.window._listeners[ev];
			if (!list) return;
			const idx = list.indexOf(fn);
			if (idx >= 0) list.splice(idx, 1);
		}
	};

	const modules = {
		baseclass: { extend: (proto) => proto },
		view: { extend: (proto) => proto },
		rpc: {
			declare: () => () => rpcResponseRef.current()
		},
		poll: {
			add: (fn, interval) => pollCallbacks.push({ fn, interval })
		},
		ui: {
			addNotification: (_title, content, type) => notifications.push({ content, type })
		},
		form: {
			Map: function (cfg, title, descr) {
				this.cfg = cfg;
				this.title = title;
				this.descr = descr;
				this.sections = [];
				this.section = (_cls, name, type) => {
					const sec = { name, type, options: [] };
					sec.option = (_optCls, key, label, optDescr) => {
						const opt = { key, label, optDescr, values: [] };
						opt.value = (valKey, valLabel) => { opt.values.push([valKey, valLabel]); };
						sec.options.push(opt);
						return opt;
					};
					this.sections.push(sec);
					return sec;
				};
				this.render = () => Promise.resolve(this);
			},
			NamedSection: function () {},
			Value: function () {},
			ListValue: function () {},
			Button: function () {}
		}
	};

	return modules;
}

function loadLuciModule(relPath, modules) {
	const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
	const lines = src.split(/\r?\n/);
	const bodyLines = [];
	const reqs = [];

	for (const line of lines) {
		const m = line.match(/^'require\s+([^\s']+)(?:\s+as\s+([^\s']+))?';$/);
		if (m) {
			const modName = m[1];
			const alias = m[2] || modName.split('.').pop();
			reqs.push({ modName, alias });
		} else {
			bodyLines.push(line);
		}
	}

	const argNames = reqs.map((r) => r.alias);
	const argValues = reqs.map((r) => {
		if (!(r.modName in modules))
			throw new Error('Unknown LuCI dependency: ' + r.modName);
		return modules[r.modName];
	});

	const fn = new Function(...argNames, bodyLines.join('\n'));
	return fn(...argValues);
}

async function run() {
	const rpcResponseRef = { current: () => Promise.resolve({ ok: false, pending: true }) };
	const notifications = [];
	const pollCallbacks = [];
	const modules = installGlobals(rpcResponseRef, notifications, pollCallbacks);

	const api = loadLuciModule('htdocs/luci-static/resources/ponstatus/api.js', modules);
	modules['ponstatus.api'] = api;

	assert.strictEqual(api.describe(undefined), 'Unexpected error while reading ONT status.');
	assert.ok(!api.describe(undefined).includes('undefined'));
	assert.ok(api.describe('pending').length > 0);
	assert.strictEqual(api.fixableInSettings('auth'), true);
	assert.strictEqual(api.fixableInSettings('nodata'), false);

	rpcResponseRef.current = () => Promise.resolve(null);
	assert.deepStrictEqual(await api.read(false), { ok: false, error: 'backend' });

	/* Overview view smoke tests */
	rpcResponseRef.current = () => Promise.resolve({
		ok: true,
		age: 1,
		temperature: 44.8,
		voltage: 3.214,
		bias_current: 14.8,
		tx_power: 2.44,
		rx_power: -27.21
	});
	const overview = loadLuciModule('htdocs/luci-static/resources/view/ponstatus/overview.js', modules);
	const tree = overview.render();
	await new Promise((r) => setTimeout(r, 10));

	assert.strictEqual(pollCallbacks.length, 1);
	assert.strictEqual(pollCallbacks[0].interval, 10);

	const grid = tree.children.find((c) => c.className && c.className.includes('pon-grid'));
	assert.strictEqual(grid.children.length, 5);
	const rxCard = grid.children[0];
	assert.ok(rxCard.className.includes('lvl-ok'));
	assert.strictEqual(rxCard.children[1].children[0].textContent, '-27.21');

	/* Pending refresh should not wipe existing good cards */
	rpcResponseRef.current = () => Promise.resolve({ ok: false, pending: true });
	const head = tree.children.find((c) => c.className && c.className.includes('pon-head'));
	await head.children[2].attrs.click();
	assert.strictEqual(rxCard.children[1].children[0].textContent, '-27.21');

	/* Rx power between -30.5 and -28.5 dBm should warn (Low) */
	rpcResponseRef.current = () => Promise.resolve({
		ok: true,
		age: 0,
		temperature: 40.0,
		voltage: 3.3,
		bias_current: 10,
		tx_power: 2.0,
		rx_power: -29.0
	});
	await pollCallbacks[0].fn();
	assert.ok(rxCard.className.includes('lvl-warn'));
	assert.strictEqual(rxCard.children[0].children[2].textContent, 'Low');

	/* Rx power under -30.5 dBm should be critical (Too low) */
	rpcResponseRef.current = () => Promise.resolve({
		ok: true,
		age: 0,
		temperature: 40.0,
		voltage: 3.3,
		bias_current: 10,
		tx_power: 2.0,
		rx_power: -30.51
	});
	await pollCallbacks[0].fn();
	assert.ok(rxCard.className.includes('lvl-crit'));
	assert.strictEqual(rxCard.children[0].children[2].textContent, 'Too low');

	/* Dark fiber / null readings */
	rpcResponseRef.current = () => Promise.resolve({
		ok: true,
		age: 0,
		temperature: 40.0,
		voltage: 3.3,
		bias_current: 0,
		tx_power: null,
		rx_power: null
	});
	await pollCallbacks[0].fn();
	assert.strictEqual(rxCard.children[1].children[0].textContent, 'No light');
	assert.strictEqual(grid.children[1].children[1].children[0].textContent, 'Off');

	/* Auth failure should show critical alert with settings link */
	rpcResponseRef.current = () => Promise.resolve({ ok: false, error: 'auth' });
	await pollCallbacks[0].fn();
	const note = tree.children.find((c) => c.className && c.className.includes('pon-note'));
	assert.strictEqual(note.hidden, false);
	assert.ok(note.className.includes('crit'));
	assert.ok(note.children.some((c) => c.attrs && c.attrs.href === '/cgi-bin/luci/admin/status/ponstatus/settings'));

	/* Cached good reading with refresh error should show Warning pill, not Healthy */
	const pill = head.children[0];
	rpcResponseRef.current = () => Promise.resolve({
		ok: true,
		age: 2,
		temperature: 44.8,
		voltage: 3.214,
		bias_current: 14.8,
		tx_power: 2.44,
		rx_power: -27.21,
		error: 'unreachable'
	});
	await pollCallbacks[0].fn();
	assert.ok(pill.className.includes('warn'));
	assert.strictEqual(pill.children[1].textContent, 'Warning');
	assert.strictEqual(note.hidden, false);

	/* Manual Refresh clicked while a background poll is in flight triggers a forced read */
	let calls = [];
	let resolveFirst;
	rpcResponseRef.current = () => {
		calls.push(calls.length);
		if (calls.length === 1) {
			return new Promise((r) => { resolveFirst = r; });
		}
		return Promise.resolve({
			ok: true,
			age: 0,
			temperature: 45.0,
			voltage: 3.214,
			bias_current: 14.8,
			tx_power: 2.44,
			rx_power: -26.50
		});
	};
	const pollPromise = pollCallbacks[0].fn();
	const clickPromise = head.children[2].attrs.click();
	assert.strictEqual(head.children[2].disabled, true);
	resolveFirst({
		ok: true,
		age: 10,
		temperature: 44.8,
		voltage: 3.214,
		bias_current: 14.8,
		tx_power: 2.44,
		rx_power: -27.21
	});
	await Promise.all([pollPromise, clickPromise]);
	assert.strictEqual(calls.length, 2);
	assert.strictEqual(rxCard.children[1].children[0].textContent, '-26.50');
	assert.strictEqual(head.children[2].disabled, false);

	/* Unmount cleanup removes ticker, visibilitychange, and pagehide listeners */
	pill.isConnected = true;
	Object.values(global.window._intervals).forEach((fn) => fn());
	assert.strictEqual(Object.keys(global.window._intervals).length, 1);
	assert.strictEqual((global.document._listeners.visibilitychange || []).length, 1);
	assert.strictEqual((global.window._listeners.pagehide || []).length, 1);
	pill.isConnected = false;
	Object.values(global.window._intervals).forEach((fn) => fn());
	assert.strictEqual(Object.keys(global.window._intervals).length, 0);
	assert.strictEqual((global.document._listeners.visibilitychange || []).length, 0);
	assert.strictEqual((global.window._listeners.pagehide || []).length, 0);

	/* Settings view smoke tests */
	const settings = loadLuciModule('htdocs/luci-static/resources/view/ponstatus/settings.js', modules);
	const map = await settings.render();
	const options = map.sections[0].options;
	assert.deepStrictEqual(options.map((o) => o.key), ['host', 'model', 'port', 'user', 'pass', '_test']);

	const testBtn = options[5];
	rpcResponseRef.current = () => Promise.resolve({ ok: true, rx_power: null, temperature: null });
	await testBtn.onclick();
	assert.strictEqual(notifications[0].type, 'info');
	assert.ok(notifications[0].content.textContent.includes('- dBm'));

	rpcResponseRef.current = () => Promise.resolve({ ok: false, pending: true });
	await testBtn.onclick();
	assert.strictEqual(notifications[1].type, 'warning');

	rpcResponseRef.current = () => Promise.resolve({ ok: false, error: 'auth' });
	await testBtn.onclick();
	assert.strictEqual(notifications[2].type, 'danger');

	rpcResponseRef.current = () => Promise.reject(new Error('ubus down'));
	await testBtn.onclick();
	assert.strictEqual(notifications[3].type, 'danger');

	console.log('UI tests passed');
}

run().catch((err) => {
	console.error(err);
	process.exit(1);
});
