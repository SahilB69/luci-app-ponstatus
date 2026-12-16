'use strict';
'require baseclass';
'require rpc';

var callGet = rpc.declare({
	object: 'ponstatus',
	method: 'get',
	params: [ 'force' ]
});

var MESSAGES = {
	unreachable: _('Cannot reach the ONT. Check the physical link and verify that the ONT address responds on the configured Telnet port.'),
	auth: _('The ONT rejected the login. Check the username and password in Settings.'),
	config: _('ONT connection settings are invalid or incomplete (address, port, or username).'),
	nodata: _('The ONT responded, but returned no valid optical telemetry.'),
	tools: _('The router is missing a required system tool (BusyBox nc or mkfifo).'),
	pending: _('Timed out waiting for the ONT reading; a background refresh is still in progress.'),
	backend: _('Cannot reach the router backend (ubus object "ponstatus"). Restart rpcd and reload this page.')
};

return baseclass.extend({
	/* force=true bypasses the backend TTL cache and queries the ONT immediately. */
	read: function (force) {
		return callGet(!!force).then(function (data) {
			if (data && typeof data === 'object')
				return data;
			return { ok: false, error: 'backend' };
		});
	},

	describe: function (code) {
		if (!code)
			return _('Unexpected error while reading ONT status.');
		return MESSAGES[code] || _('Unexpected error (%s).').format(code);
	},

	/* Returns true for errors that can be resolved from the Settings view. */
	fixableInSettings: function (code) {
		return code === 'auth' || code === 'config' || code === 'unreachable';
	}
});
