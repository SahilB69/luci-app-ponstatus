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
		var m = new form.Map('ponstatus', _('PON Status: ONT connection'),
			_('Telnet credentials used to read optical module diagnostics from the ONT. ' +
			  'Ensure the router can reach the ONT management address (for example over a dedicated management interface).'));
		var s = m.section(form.NamedSection, 'main', 'ponstatus');
		var o;

		o = s.option(form.Value, 'host', _('ONT address'),
			_('IPv4/IPv6 address or hostname of the ONT Telnet service.'));
		o.datatype = 'host';
		o.default = '192.168.1.1';
		o.placeholder = '192.168.1.1';
		o.rmempty = false;

		o = s.option(form.Value, 'port', _('Telnet port'),
			_('TCP port for the ONT Telnet management interface.'));
		o.datatype = 'port';
		o.default = '23';
		o.placeholder = '23';
		o.rmempty = false;

		o = s.option(form.Value, 'user', _('Username'),
			_('ONT Telnet login username (typically root).'));
		o.default = 'root';
		o.placeholder = 'root';
		o.rmempty = false;

		o = s.option(form.Value, 'pass', _('Password'),
			_('ONT Telnet login password, stored in /etc/config/ponstatus with mode 600.'));
		o.password = true;
		o.rmempty = true;

		o = s.option(form.Button, '_test', _('Connection test'));
		o.inputtitle = _('Test connection');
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
