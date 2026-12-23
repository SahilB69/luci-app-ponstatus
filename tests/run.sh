#!/bin/sh
# Runs the rpcd plugin under BusyBox against a mock ZTE Telnet server.
# Needs: busybox, python3. Usage: sh tests/run.sh
cd "$(dirname "$0")/.." || exit 1

PLUGIN=$PWD/root/usr/libexec/rpcd/ponstatus
MOCK=$PWD/tests/mock_ont.py
T=$(mktemp -d)
if command -v busybox >/dev/null 2>&1; then
	TEST_PATH=$T/bin
	mkdir "$TEST_PATH"
	busybox --install -s "$TEST_PATH"
	TEST_SH=$TEST_PATH/sh
else
	echo "Note: busybox not found; using system utilities." >&2
	TEST_PATH=/usr/local/bin:/usr/bin:/bin
	TEST_SH=/bin/sh
fi
PORT=2323
FAIL=0
MPID=

cleanup_test() {
	[ -n "$MPID" ] && { kill "$MPID" 2>/dev/null; wait "$MPID" 2>/dev/null; }
	rm -rf "$T"
}
trap cleanup_test EXIT INT TERM

cat > "$T/functions.sh" <<'STUB'
config_load() { :; }
config_get() { eval "$1=\${T_$3:-\$4}"; }
STUB

call() {
	printf '%s' "${1:-{\}}" | env -i PATH="$TEST_PATH" PONSTATUS_DIR="$T/state" PONSTATUS_LIB="$T/functions.sh" \
		T_host="${T_host:-127.0.0.1}" T_port="${T_port-$PORT}" T_user="${T_user-root}" T_pass=secret \
		"$TEST_SH" "$PLUGIN" call get
}

start() {
	stop
	rm -rf "$T/state" "$T/conns"
	: > "$T/conns"
	python3 "$MOCK" "$1" "$PORT" "$T/conns" &
	MPID=$!
	sleep 0.6
}

start_keep_state() {
	stop
	: > "$T/conns"
	python3 "$MOCK" "$1" "$PORT" "$T/conns" &
	MPID=$!
	sleep 0.6
}

stop() {
	if [ -n "$MPID" ]; then
		kill "$MPID" 2>/dev/null
		wait "$MPID" 2>/dev/null
		MPID=
	fi
}

conns() {
	wc -l < "$T/conns" | tr -d ' '
}

check() {
	if printf '%s' "$3" | grep -qE "$2" && printf '%s' "$3" | python3 -c 'import json,sys; json.load(sys.stdin)'; then
		echo "ok    $1"
	else
		echo "FAIL  $1  -> $3"
		FAIL=1
	fi
}

assert_clean_state() {
	leftover=$(ls "$T/state" 2>/dev/null | grep -vE '^(data|err)$' | tr '\n' ' ')
	if [ -z "$leftover" ]; then
		echo "ok    no leftover temporary state ($1)"
	else
		echo "FAIL  leftover state ($1): $leftover"
		FAIL=1
	fi
}

GOOD='"ok":true,"age":[0-9]+,"temperature":44.8,"voltage":3.214,"bias_current":14.8,"tx_power":2.44,"rx_power":-27.21'

list_out=$(env -i PATH="$TEST_PATH" "$TEST_SH" "$PLUGIN" list)
check "ubus list signature" '"get":\{"force":true\}' "$list_out"

start ok
s=$(date +%s)
out=$(call)
e=$(date +%s)
check "fresh read" "$GOOD" "$out"
echo "      first read took $((e - s)) s"
out=$(call)
check "cache hit" "$GOOD" "$out"
[ "$(conns)" = 1 ] && echo "ok    one ONT session for two calls" || { echo "FAIL  sessions: $(conns)"; FAIL=1; }
out=$(call '{ "force" : true }')
check "force skips cache" "$GOOD" "$out"
[ "$(conns)" = 2 ] && echo "ok    force opened a new session" || { echo "FAIL  sessions: $(conns)"; FAIL=1; }
assert_clean_state "basic"
stop

start ok
for i in 1 2 3 4 5; do call > "$T/par$i" & done
wait $! 2>/dev/null
sleep 4
bad=0
for i in 1 2 3 4 5; do grep -q '"ok":true' "$T/par$i" || bad=1; done
[ "$bad" = 0 ] && [ "$(conns)" = 1 ] && echo "ok    5 parallel callers share one session" || { echo "FAIL  parallel (sessions: $(conns))"; FAIL=1; }
assert_clean_state "parallel"
stop

start nologin;   out=$(call); check "shell without login" "$GOOD" "$out"; stop
start nopass;    out=$(call); check "login without password prompt" "$GOOD" "$out"; stop
start passonly;  out=$(call); check "password-only prompt" "$GOOD" "$out"; stop
start dark;      out=$(call); check "no rx light -> null" '"rx_power":null' "$out"; stop
start cold;      out=$(call); check "negative temp & tx off -> null" '"temperature":-1\.0.*"tx_power":null' "$out"; stop
start badoutput; out=$(call); check "non-numeric telemetry -> nodata" '"ok":false,"error":"nodata"' "$out"; stop
start negvolt;   out=$(call); check "negative unsigned field -> nodata" '"ok":false,"error":"nodata"' "$out"; stop
start badauth;   out=$(call); check "wrong password -> auth" '"ok":false,"error":"auth"' "$out"; stop

start ok
out=$(T_user= call);  check "no username -> config" '"ok":false,"error":"config"' "$out"
out=$(T_host=-x call); check "bad host -> config" '"ok":false,"error":"config"' "$out"
out=$(T_port=0 call);  check "port 0 -> config" '"ok":false,"error":"config"' "$out"
out=$(T_port=023 call); check "leading-zero port -> config" '"ok":false,"error":"config"' "$out"
out=$(T_port=70000 call); check "port > 65535 -> config" '"ok":false,"error":"config"' "$out"
out=$(T_port=99999999999999999999999 call); check "oversized port -> config" '"ok":false,"error":"config"' "$out"
assert_clean_state "config errors"
stop

start ok
call >/dev/null
stop
sleep 6
out=$(call)
check "ONT gone: last reading kept + error" "$GOOD.*\"error\":\"unreachable\"" "$out"
start_keep_state ok
out=$(call '{"force":true}')
check "recovery clears previous error" "$GOOD\}$" "$out"
stop
rm -rf "$T/state"
out=$(call)
check "connection refused -> unreachable" '"ok":false,"error":"unreachable"' "$out"

start silent
s=$(date +%s)
out=$(call)
e=$(date +%s)
stop
check "silent ONT times out with unreachable" '"ok":false,"error":"unreachable"' "$out"
[ $((e - s)) -le 12 ] && echo "ok    bounded time ($((e - s)) s)" || { echo "FAIL  took $((e - s)) s"; FAIL=1; }
assert_clean_state "silent"

[ "$FAIL" = 0 ] && echo "ALL PASSED" || echo "FAILURES"
exit "$FAIL"
