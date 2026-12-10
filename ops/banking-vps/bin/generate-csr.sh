#!/usr/bin/env bash
set -euo pipefail
umask 077
out=${1:?new private directory required}
[[ ! -e "$out" ]] || exit 2
mkdir -m 0700 "$out"
# Interactive subject; no organization, bank identity or certificate policy invented.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$out/client-key.pem" 2>/dev/null
openssl req -new -sha256 -key "$out/client-key.pem" -out "$out/client.csr"
printf 'CSR_ready_private_key_must_not_leave_secure_storage\n'
