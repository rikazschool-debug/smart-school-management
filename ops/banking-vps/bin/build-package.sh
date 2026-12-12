#!/usr/bin/env bash
set -euo pipefail
umask 077
out=${1:?new isolated output directory required}
[[ ! -e "$out" ]] || { printf 'output_already_exists\n'; exit 2; }
[[ ${BANK_SOURCE_COMMIT:-} =~ ^[0-9a-f]{40}$ ]] || { printf 'full_source_commit_required\n'; exit 2; }
bun=${BUN_EXE:-bun}
[[ $("$bun" --version) == 1.3.11 ]] || { printf 'reviewed_bun_version_required\n'; exit 2; }
mkdir -p "$out/ops/banking-vps"
out=$(realpath "$out")
source_root=$(pwd -P)
context=$(mktemp -d /tmp/rikaz-bank-build.XXXXXXXX)
[[ "$context" == /tmp/rikaz-bank-build.* && -d "$context" && ! -L "$context" ]] || exit 2
trap 'rm -rf -- "$context"' EXIT
cp -R src ops tsconfig.json "$context/"
ln -s "$(realpath node_modules)" "$context/node_modules"
# A dedicated compiler context preserves library re-exports. The app manifest stays untouched.
printf '{"name":"rikaz-bank-standalone-build","private":true,"type":"module","sideEffects":true}\n' > "$context/package.json"
for entry in gateway worker database snb-lab rjhi-lab; do
 source="ops/banking-vps/$entry.mjs"
 [[ -f "$source" ]] || source="ops/banking-vps/$entry.ts"
 (cd "$context" && "$bun" build "$source" --target=bun --format=esm --packages=bundle --outfile "$out/ops/banking-vps/$entry.mjs")
 [[ $(wc -c < "$out/ops/banking-vps/$entry.mjs") -gt 2000 ]] || { printf 'empty_or_incomplete_artifact\n'; exit 3; }
done
export BANK_PACKAGE_OUTPUT="$out"
"$bun" -e 'const p=process.env.BANK_PACKAGE_OUTPUT+"/ops/banking-vps/";for(const [name,keys]of [["gateway",["gatewayHandler"]],["worker",["workerCycle"]],["database",["databaseRpc","validateDatabaseTarget"]],["snb-lab",["createIsolatedIsdAdapter","decodeSnbNotification","parseSnbXml","signSnbBytes"]],["rjhi-lab",["RjhiBankAdapter","createRjhiFixtureAdapter","rjhiFixtureBalance"]]]){const m=await import(p+name+".mjs");if(keys.some(k=>typeof m[k]!=="function"))throw Error("artifact_exports_missing:"+name);}console.log(JSON.stringify({bankPackageImportsVerified:true,providerCalls:false}));'
(cd "$out" && sha256sum ops/banking-vps/gateway.mjs ops/banking-vps/worker.mjs ops/banking-vps/database.mjs > COMPATIBLE-P89-LIMITED-IDENTITY)
cp ops/banking-vps/preflight.sql "$out/ops/banking-vps/"
cp -R ops/banking-vps/systemd ops/banking-vps/nginx ops/banking-vps/bin "$out/ops/banking-vps/"
cp -R ops/banking-vps/production "$out/ops/banking-vps/"
printf '{"source_commit":"%s","environment":"test","bank_activation":false,"bun":"1.3.11"}\n' "$BANK_SOURCE_COMMIT" > "$out/package.json"
printf 'standalone_bank_package_built_activation_closed\n'
