"""Nginx can traverse this runtime directory only; preserve its service ownership.

Changing the shared RuntimeDirectory group makes systemd recursively re-own its
contents when the other service starts. A named search-only ACL avoids that race
and does not add the bank UID to nginx's group or grant access to credentials.
"""
import ctypes,os,pathlib,pwd,stat
def grant_search(path,uid):
 assert isinstance(uid,int)and 0<=uid<0xffffffff
 lib=ctypes.CDLL('libacl.so.1',use_errno=True)
 lib.acl_from_text.argtypes=[ctypes.c_char_p];lib.acl_from_text.restype=ctypes.c_void_p
 lib.acl_set_fd.argtypes=[ctypes.c_int,ctypes.c_void_p];lib.acl_set_fd.restype=ctypes.c_int
 lib.acl_free.argtypes=[ctypes.c_void_p];lib.acl_free.restype=ctypes.c_int
 fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
 acl=None
 try:
  assert stat.S_ISDIR(os.fstat(fd).st_mode)
  acl=lib.acl_from_text(('u::rwx,u:'+str(uid)+':--x,g::r-x,m::r-x,o::---').encode())
  if not acl or lib.acl_set_fd(fd,acl)!=0:raise OSError(ctypes.get_errno(),'runtime_directory_acl_refused')
 finally:
  if acl:lib.acl_free(acl)
  os.close(fd)
def grant_socket(path,uid,owner_uid):
 """Pin the socket inode; never follow a caller-replaced path or change its group."""
 assert isinstance(uid,int)and 0<=uid<0xffffffff
 lib=ctypes.CDLL('libacl.so.1',use_errno=True)
 lib.acl_from_text.argtypes=[ctypes.c_char_p];lib.acl_from_text.restype=ctypes.c_void_p
 lib.acl_set_file.argtypes=[ctypes.c_char_p,ctypes.c_int,ctypes.c_void_p];lib.acl_set_file.restype=ctypes.c_int
 lib.acl_free.argtypes=[ctypes.c_void_p];lib.acl_free.restype=ctypes.c_int
 fd=os.open(path,os.O_PATH|os.O_NOFOLLOW);acl=None
 try:
  s=os.fstat(fd);assert stat.S_ISSOCK(s.st_mode)and s.st_uid==owner_uid
  acl=lib.acl_from_text(('u::rw-,u:'+str(uid)+':rw-,g::rw-,m::rw-,o::---').encode())
  # Linux ACL_TYPE_ACCESS; /proc/self/fd pins the O_PATH-verified socket inode.
  if not acl or lib.acl_set_file(('/proc/self/fd/'+str(fd)).encode(),0x8000,acl)!=0:raise OSError(ctypes.get_errno(),'runtime_socket_acl_refused')
 finally:
  if acl:lib.acl_free(acl)
  os.close(fd)
def clear_stale_socket(directory,owner_uid):
 p=directory/'gateway.sock'
 try:s=p.lstat()
 except FileNotFoundError:return
 assert stat.S_ISSOCK(s.st_mode)and s.st_uid==owner_uid,'unexpected_runtime_socket_path'
 p.unlink()
if __name__=='__main__':
 p=pathlib.Path('/run/rikaz-bank-production');account=pwd.getpwnam('rikaz-bank-production');s=p.lstat()
 assert s.st_uid==account.pw_uid and s.st_gid==account.pw_gid and stat.S_ISDIR(s.st_mode)
 grant_search(p,pwd.getpwnam('www-data').pw_uid)
 # Gateway ExecStartPre runs after its prior process has stopped. An old socket
 # must not make ExecStartPost grant access before Bun replaces it with a new one.
 clear_stale_socket(p,account.pw_uid)
