"""Install an additive reviewed backup extension; preserve the existing timer/logic."""
import hashlib,pathlib,shutil
expected='3443989fda8a32011454d1f7cb3294cce269a61d7d6fdaa1e43ef522f7bd1bce'
root=pathlib.Path('/opt/rikaz-backup');original=root/('production-backup-'+expected+'.py')
assert hashlib.sha256(original.read_bytes()).hexdigest()==expected
entry=pathlib.Path('/usr/local/sbin/rikaz-supabase-backup');before=entry.read_text();assert str(original)in before
extension=pathlib.Path(__file__).with_name('backup-extension.py');assert extension.is_file()
dest=root/('bank-production-extension-'+hashlib.sha256(extension.read_bytes()).hexdigest()+'.py');shutil.copyfile(extension,dest);dest.chmod(0o600)
source=original.read_text();needle="  # Preserve the existing daily configuration scope and add the application's recovery configuration."
assert source.count(needle)==1
extra="  import importlib.util\n  spec=importlib.util.spec_from_file_location('bank_production_recovery',"+repr(str(dest))+");module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);module.append_recovery(z,cmd)\n"
source=source.replace(needle,extra+needle);compile(source,'production-backup','exec')
updated=root/('production-backup-'+hashlib.sha256(source.encode()).hexdigest()+'.py');updated.write_text(source);updated.chmod(0o600)
saved=pathlib.Path('/var/lib/rikaz-bank-production/admin/backup-entry-before.sh');assert not saved.exists();saved.write_text(before);saved.chmod(0o600)
entry.write_text('#!/bin/sh\nexec /usr/bin/python3 -I '+str(updated)+'\n');entry.chmod(0o700)
print('{"backupExtended":true,"timerChanged":false,"existingRecoveryLogicPreserved":true}')
