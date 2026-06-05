#!/usr/bin/env bash
# Instaleaza extensia din .vsix (VS Code sau Cursor). Nu necesita Node.js.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FORCE=0
VSIX_PATH=""

while [[ $# -gt 0 ]]; do
	case "$1" in
		--force) FORCE=1; shift ;;
		--vsix) VSIX_PATH="$2"; shift 2 ;;
		*) echo "Argument necunoscut: $1"; exit 1 ;;
	esac
done

find_vsix() {
	if [[ -n "$VSIX_PATH" && -f "$VSIX_PATH" ]]; then
		echo "$VSIX_PATH"
		return
	fi
	for dir in "$REPO_ROOT/release" "$REPO_ROOT" "$SCRIPT_DIR"; do
		local f
		f="$(ls -t "$dir"/opencart-old-versions-navigation-*.vsix 2>/dev/null | head -1 || true)"
		if [[ -n "$f" && -f "$f" ]]; then
			echo "$f"
			return
		fi
	done
}

find_cli() {
	local -a found=()
	if command -v code >/dev/null 2>&1; then found+=("code:VS Code"); fi
	if command -v cursor >/dev/null 2>&1; then found+=("cursor:Cursor"); fi
	printf '%s\n' "${found[@]}"
}

VSIX="$(find_vsix || true)"
if [[ -z "$VSIX" ]]; then
	echo "Nu am gasit .vsix. Ruleaza build-release sau copiaza folderul release/."
	exit 1
fi

echo "Fisier extensie: $VSIX"

mapfile -t CLIS < <(find_cli)
if [[ ${#CLIS[@]} -eq 0 ]]; then
	echo "Nu am gasit 'code' sau 'cursor' in PATH."
	echo "Manual: code --install-extension \"$VSIX\""
	exit 1
fi

install_one() {
	local cli="${1%%:*}"
	local name="${1##*:}"
	local -a args=(--install-extension "$VSIX")
	[[ $FORCE -eq 1 ]] && args+=(--force)
	echo "Instalez in $name ($cli)..."
	"$cli" "${args[@]}"
}

if [[ ${#CLIS[@]} -eq 1 ]]; then
	install_one "${CLIS[0]}"
else
	echo "Editoare gasite:"
	for i in "${!CLIS[@]}"; do
		echo "  $((i+1))) ${CLIS[$i]##*:}"
	done
	read -r -p "Alege [1]: " pick
	pick="${pick:-1}"
	install_one "${CLIS[$((pick-1))]}"
fi

echo ""
echo "Instalare reusita. Reporneste editorul si deschide proiectul OpenCart."
