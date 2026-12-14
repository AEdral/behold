#!/usr/bin/env bash
# Behold: starts the DM's server. For Android (Termux), Linux and macOS; on Windows use start.bat.
#   bash start.sh            (PORT=3001 bash start.sh for another port)
# On Android: install Termux, then in Termux:  pkg install git && git clone <repo> && cd behold && bash start.sh
cd "$(dirname "$0")" || exit 1

TERMUX=0
if [ -n "$TERMUX_VERSION" ] || [ -d /data/data/com.termux/files ]; then TERMUX=1; fi

# Node.js 18 or newer (Termux: installed here the first time)
if ! command -v node >/dev/null 2>&1; then
	if [ "$TERMUX" = 1 ]; then
		echo "Installing Node.js (first start only)..."
		pkg install -y nodejs-lts || pkg install -y nodejs || { echo "Could not install Node.js: run 'pkg update' and try again."; exit 1; }
	else
		echo "Node.js 18+ is required: https://nodejs.org"; exit 1
	fi
fi
MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$MAJOR" -lt 18 ]; then echo "Node.js $(node -v) is too old: 18 or newer is needed."; exit 1; fi

export PORT="${PORT:-3000}"

# this device's address on the Wi-Fi (or on its own hotspot), for the players' links
# (recent Android versions may refuse to list them: then set it by hand, e.g. LAN_IP=192.168.1.23 bash start.sh)
lan_ip () {
	node -e 'try { const a = Object.entries(require("os").networkInterfaces()).flatMap(([n, l]) => l.map(x => ({n, ...x}))).filter(x => x.family === "IPv4" && !x.internal); const w = a.find(x => /^(wlan|ap|swlan|wl|en|eth)/.test(x.n)) || a[0]; if (w) console.log(w.address); } catch (e) {}' 2>/dev/null
	{ ip -4 -o addr show 2>/dev/null | awk '{print $2, $4}'; ifconfig 2>/dev/null | awk '/^[a-z]/{i=$1} /inet /{print i, $2}'; } 2>/dev/null \
		| sed 's#/.*##; s#addr:##' | grep -vE ' (127\.|0\.)' | grep -E '^(wlan|ap|swlan|eth|en|wl)' | awk '{print $2}'
	command -v termux-wifi-connectioninfo >/dev/null 2>&1 && termux-wifi-connectioninfo 2>/dev/null | sed -n 's/.*"ip": *"\([0-9.]*\)".*/\1/p'
}
IP="${LAN_IP:-$(lan_ip | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | grep -v '^0\.' | head -1)}"
[ -n "$IP" ] && export LAN_IP="$IP"

echo ""
echo "  Behold - DM server"
echo "  On this device:     http://localhost:$PORT"
if [ -n "$IP" ]; then echo "  Players (same Wi-Fi or this phone's hotspot): http://$IP:$PORT"
else echo "  Players on the same Wi-Fi: http://<this phone's IP>:$PORT (Settings > Wi-Fi > network details)"; fi
echo "  Online games: the 'Online' button on a fight (DM home -> menu -> Online play)."
echo "  Stop with Ctrl+C (Termux: the CTRL key above the keyboard, then C)."
echo ""

# Android: keep running with the screen off, and open the browser
if [ "$TERMUX" = 1 ]; then
	command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
	trap 'command -v termux-wake-unlock >/dev/null 2>&1 && termux-wake-unlock' EXIT
	(sleep 3; command -v termux-open-url >/dev/null 2>&1 && termux-open-url "http://localhost:$PORT") &
elif command -v xdg-open >/dev/null 2>&1; then (sleep 2; xdg-open "http://localhost:$PORT" >/dev/null 2>&1) &
elif command -v open >/dev/null 2>&1; then (sleep 2; open "http://localhost:$PORT") &
fi

node server.js
