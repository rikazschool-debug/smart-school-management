"""Give nginx access to this socket only, without shared group membership."""
import os,pathlib,pwd,runpy,stat,time
p=pathlib.Path('/run/rikaz-bank-production/gateway.sock')
for _ in range(100):
 if p.exists():break
 time.sleep(.1)
assert stat.S_ISSOCK(p.lstat().st_mode)and not p.is_symlink()
grant=runpy.run_path(str(pathlib.Path(__file__).with_name('directory-access.py')))['grant_socket']
grant(p,pwd.getpwnam('www-data').pw_uid,pwd.getpwnam('rikaz-bank-production').pw_uid)
