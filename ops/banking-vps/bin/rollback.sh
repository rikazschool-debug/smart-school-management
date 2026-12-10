#!/usr/bin/env bash
set -euo pipefail
umask 077
root=${BANK_RELEASE_ROOT:-/opt/rikaz-bank}
version=${1:?previous compatible release required}
[[ "$version" =~ ^[a-zA-Z0-9._-]+$ ]] || exit 2
[[ -d "$root/releases/$version" && ! -L "$root/releases/$version" ]] || exit 2
release="$root/releases/$version"
[[ -f "$release/COMPATIBLE-P89-LIMITED-IDENTITY" && ! -L "$release/COMPATIBLE-P89-LIMITED-IDENTITY" ]] || exit 3
# Compatibility is approval of these exact artifacts, not just an old release name.
for file in ops/banking-vps/gateway.mjs ops/banking-vps/worker.mjs ops/banking-vps/database.mjs; do
 [[ -f "$release/$file" && ! -L "$release/$file" ]] || exit 3
done
(cd "$release" && sha256sum --strict --status -c COMPATIBLE-P89-LIMITED-IDENTITY) || exit 3
if [[ ${BANK_ISOLATED:-0} != 1 ]]; then
 [[ ${BANK_VPS_APPROVED:-0} == 1 ]] || { printf 'approval_required\n'; exit 4; }
 install -m 0600 /dev/null /etc/rikaz-bank/STOP
 systemctl stop rikaz-bank-worker rikaz-bank-gateway
fi
# Database migrations remain in place. No down-migration, restore or finance mutation.
ln -s "$root/releases/$version" "$root/current.next"
mv -Tf "$root/current.next" "$root/current"
printf 'code_rolled_back_activation_still_closed\n'
