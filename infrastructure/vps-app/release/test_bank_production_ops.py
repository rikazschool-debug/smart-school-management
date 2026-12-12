import configparser,importlib.util,os,pathlib,socket,stat,struct,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[3]
def module(name):
 p=ROOT/'ops/banking-vps/production'/name;spec=importlib.util.spec_from_file_location('bank_ops_'+name.replace('-','_'),p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
@unittest.skipUnless(sys.platform=='linux','POSIX permissions and native Linux ACLs')
class ProductionDirectoryTest(unittest.TestCase):
 def test_units_do_not_share_runtime_directory_and_worker_owns_heartbeat_path(self):
  root=ROOT/'ops/banking-vps/production';units=[]
  for name in ['gateway','worker']:
   p=configparser.ConfigParser(strict=False,interpolation=None);p.read(root/(name+'.service'));units.append(p['Service'])
  gateway,worker=units;self.assertNotEqual(gateway['RuntimeDirectory'],worker['RuntimeDirectory'])
  env=dict(line.split('=',1)for line in(root/'runtime.env.example').read_text().splitlines()if '='in line)
  self.assertEqual(str(pathlib.PurePosixPath(env['BANK_HEARTBEAT']).parent),'/run/'+worker['RuntimeDirectory'])
  self.assertEqual(worker['ReadWritePaths'],'/run/'+worker['RuntimeDirectory'])
 def test_code_stays_traversable_with_private_umask(self):
  with tempfile.TemporaryDirectory()as tmp:
   p=pathlib.Path(tmp)/'code';old=os.umask(0o077)
   try:module('install.py').code_directory(p)
   finally:os.umask(old)
   self.assertEqual(stat.S_IMODE(p.stat().st_mode),0o755)
 def test_code_directory_refuses_symlink(self):
  with tempfile.TemporaryDirectory()as tmp:
   p=pathlib.Path(tmp);target=p/'private';target.mkdir(mode=0o700);link=p/'code';link.symlink_to(target,target_is_directory=True)
   with self.assertRaises(AssertionError):module('install.py').code_directory(link)
   self.assertEqual(stat.S_IMODE(target.stat().st_mode),0o700)
 def test_search_acl_preserves_owner_and_group_and_grants_no_listing_or_write(self):
  with tempfile.TemporaryDirectory()as tmp:
   p=pathlib.Path(tmp);before=p.stat();uid=os.getuid()+1;module('directory-access.py').grant_search(p,uid)
   after=p.stat();self.assertEqual((after.st_uid,after.st_gid),(before.st_uid,before.st_gid))
   data=os.getxattr(p,'system.posix_acl_access');self.assertEqual(struct.unpack_from('<I',data)[0],2)
   entries=[struct.unpack_from('<HHI',data,i)for i in range(4,len(data),8)]
   self.assertIn((2,1,uid),entries);self.assertIn((32,0,0xffffffff),entries)
   self.assertEqual(stat.S_IMODE(after.st_mode),0o750)
 def test_search_acl_refuses_symlink(self):
  with tempfile.TemporaryDirectory()as tmp:
   p=pathlib.Path(tmp);target=p/'target';target.mkdir(mode=0o700);link=p/'link';link.symlink_to(target,target_is_directory=True)
   with self.assertRaises(OSError):module('directory-access.py').grant_search(link,os.getuid()+1)
   self.assertEqual(stat.S_IMODE(target.stat().st_mode),0o700)
 def test_socket_acl_survives_service_ownership_and_mode_updates(self):
  with tempfile.TemporaryDirectory()as tmp,socket.socket(socket.AF_UNIX)as server:
   p=pathlib.Path(tmp)/'gateway.sock';server.bind(str(p));before=p.stat();uid=os.getuid()+1
   module('directory-access.py').grant_socket(p,uid,os.getuid());os.chown(p,-1,before.st_gid);p.chmod(0o660)
   data=os.getxattr(p,'system.posix_acl_access');entries=[struct.unpack_from('<HHI',data,i)for i in range(4,len(data),8)]
   self.assertIn((2,6,uid),entries);self.assertIn((32,0,0xffffffff),entries)
   self.assertEqual((p.stat().st_uid,p.stat().st_gid),(before.st_uid,before.st_gid))
 def test_socket_acl_refuses_regular_file_and_symlink(self):
  with tempfile.TemporaryDirectory()as tmp:
   p=pathlib.Path(tmp)/'private';p.write_text('synthetic only');p.chmod(0o600);link=pathlib.Path(tmp)/'link';link.symlink_to(p)
   for target in [p,link]:
    with self.assertRaises(AssertionError):module('directory-access.py').grant_socket(target,os.getuid()+1,os.getuid())
   self.assertEqual(stat.S_IMODE(p.stat().st_mode),0o600)
 def test_gateway_start_removes_only_its_owned_stale_socket(self):
  with tempfile.TemporaryDirectory()as tmp:
   d=pathlib.Path(tmp);p=d/'gateway.sock';server=socket.socket(socket.AF_UNIX);server.bind(str(p));server.close()
   module('directory-access.py').clear_stale_socket(d,os.getuid());self.assertFalse(p.exists())
   p.write_text('synthetic non-socket must survive')
   with self.assertRaises(AssertionError):module('directory-access.py').clear_stale_socket(d,os.getuid())
   self.assertTrue(p.exists())
