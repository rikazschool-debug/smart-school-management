"""Give nginx access to this socket only, without shared group membership."""
import grp,os,pathlib,stat,time
p=pathlib.Path('/run/rikaz-bank-production/gateway.sock')
for _ in range(100):
 if p.exists():break
 time.sleep(.1)
assert stat.S_ISSOCK(p.lstat().st_mode)and not p.is_symlink()
os.chown(p,-1,grp.getgrnam('www-data').gr_gid);p.chmod(0o660)
