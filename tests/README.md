# Regression tests

## Backend (`tests/run.sh`)

Run on Linux with BusyBox and Python 3 installed:

```sh
sh tests/run.sh
```

The script exercises the `rpcd` backend against a local mock ZTE ONT over Telnet (`tests/mock_ont.py`). It checks telemetry parsing, caching, concurrent callers, timeouts, and configuration/connection errors. It does not replace testing on the target router and ONT firmware.

## Frontend (`tests/test_ui.js`)

Run with Node.js:

```sh
node tests/test_ui.js
```

Exercises `api.js`, `overview.js`, and `settings.js` using minimal LuCI DOM/module stubs.
