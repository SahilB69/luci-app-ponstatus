# luci-app-ponstatus

A LuCI page at **Status → PON Status** showing optical Rx/Tx power, module temperature, supply voltage and Tx bias current for compatible **ZTE** and **GX Earth 2022 / Realtek** ONTs over Telnet.

- **ZTE ONTs (e.g., F670L):** reads diagnostics via `opticaltst -getpara`.
- **GX Earth 2022 / Realtek ONTs:** reads diagnostics via `diag pon get transceiver ...`.
- **Auto-detect (default):** tries `opticaltst -getpara` first and falls back to Realtek `diag` on the same Telnet session.

## Requirements

- OpenWrt with LuCI.
- BusyBox `nc` and `mkfifo`.
- Network access from the router to the ONT's management IP and Telnet port (usually `23` on ZTE, `56090` on GX Earth 2022).
- A compatible ONT/firmware supporting either `opticaltst -getpara` or `diag pon get transceiver`.

## Install

**Recommended:** install a package built for your exact OpenWrt release and target. The published [latest APK](https://github.com/SahilB69/luci-app-ponstatus/releases/download/latest/luci-app-ponstatus.apk) is built for **OpenWrt 25.12.5, mediatek/filogic** and must not be installed on other targets/releases.

On a compatible APK-based router, run as root over SSH:

```sh
wget -O /tmp/luci-app-ponstatus.apk https://github.com/SahilB69/luci-app-ponstatus/releases/download/latest/luci-app-ponstatus.apk && apk add --allow-untrusted /tmp/luci-app-ponstatus.apk
```

See [INSTALL.md](INSTALL.md) for source installation, package installation and build instructions.

## Configure

In LuCI, open **Status → PON Status → Settings**. Select the **ONT Model** (`Auto-detect`, `ZTE (opticaltst)`, or `GX Earth 2022 / Realtek (diag)`), enter the ONT management IP, Telnet port (`23` for ZTE, `56090` for GX Earth 2022), username (`root` for ZTE, `admin` for GX Earth 2022) and password, then select **Save & Apply** and **Test Connection**. Existing configuration is preserved during upgrades; credentials are stored in `/etc/config/ponstatus` with mode 600.

## Behavior

- The backend caches readings in `/tmp/ponstatus`; data older than five seconds triggers a background refresh.
- The page polls every ten seconds and pauses polling while the browser tab is hidden.
- If a refresh fails, the last good reading may remain visible with a warning.

## Troubleshooting

- **No reading:** run `ubus call ponstatus get '{"force":true}'` over SSH.
- **Cannot connect:** check the router's route to the ONT, management IP and Telnet port.
- **Unexpected/missing values:** confirm that the ONT firmware supports `opticaltst -getpara` or `diag pon get transceiver`, or set **ONT Model** explicitly under Settings.

## Development

- Build instructions: [docs/BUILD.md](docs/BUILD.md)
- Regression tests: run `sh tests/run.sh` on Linux with BusyBox and Python 3.
- License: Apache-2.0 (see [LICENSE](LICENSE)).
