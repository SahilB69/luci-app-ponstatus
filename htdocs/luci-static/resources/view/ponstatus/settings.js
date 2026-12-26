'use strict';
'require view';
'require form';
'require ui';
'require ponstatus.api as api';

function formatReading(value, decimals) {
	return (typeof value === 'number' && isFinite(value)) ? value.toFixed(decimals) : '-';
}

return view.extend({
	render: function () {
		var m = new form.Map('ponstatus', _('PON Status — ONT Connection'),
			_('Telnet credentials used to read optical module diagnostics from the ONT. ' +
			  'Ensure the router has a route to the ONT management address.'));
		var s = m.section(form.NamedSection, 'main', 'ponstatus');
		var o;

		o = s.option(form.Value, 'host', _('ONT Address'),
			_('IPv4/IPv6 address or hostname of the ONT Telnet service.'));
		o.datatype = 'host';
		o.default = '192.168.1.1';
		o.placeholder = '192.168.1.1';
		o.rmempty = false;

		o = s.option(form.ListValue, 'model', _('ONT Model'),
			_('Optical diagnostics backend. Auto detects ZTE (opticaltst) or Realtek/GX Earth 2022 (diag).'));
		o.value('auto', _('Auto-detect'));
		o.value('zte', _('ZTE (opticaltst)'));
		o.value('earth2022', _('GX Earth 2022 / Realtek (diag)'));
		o.default = 'auto';
		o.rmempty = false;

		o = s.option(form.Value, 'port', _('Telnet Port'),
			_('TCP port for the ONT Telnet management interface (23 for ZTE, 56090 for Earth 2022).'));
		o.datatype = 'port';
		o.default = '23';
		o.placeholder = '23';
		o.rmempty = false;

		o = s.option(form.Value, 'user', _('Username'),
			_('ONT Telnet login username (typically root for ZTE, admin for Earth 2022).'));
		o.default = 'root';
		o.placeholder = 'root';
		o.rmempty = false;

		o = s.option(form.Value, 'pass', _('Password'),
			_('ONT Telnet login password, stored in /etc/config/ponstatus with mode 600.'));
		o.password = true;
		o.rmempty = true;

		o = s.option(form.Button, '_test', _('Connection Test'));
		o.inputtitle = _('Test Connection');
		o.inputstyle = 'action';
		o.description = _('Tests the saved settings. Select "Save & Apply" first if you modified any fields.');
		o.onclick = function () {
			return api.read(true).then(function (d) {
				if (d && d.ok && !d.error) {
					ui.addNotification(null, E('p', _('Connected. Rx power %s dBm, temperature %s °C.')
						.format(formatReading(d.rx_power, 2), formatReading(d.temperature, 1))), 'info');
				} else if (d && d.pending && !d.error) {
					ui.addNotification(null, E('p', api.describe('pending')), 'warning');
				} else {
					ui.addNotification(null, E('p', api.describe(d && d.error)), 'danger');
				}
			}, function () {
				ui.addNotification(null, E('p', api.describe('backend')), 'danger');
			});
		};

		return m.render();
	}
});
