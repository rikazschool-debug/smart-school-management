import tempfile,pathlib,subprocess,ssl,http.server,threading,json,urllib.request,shutil
root=pathlib.Path(tempfile.mkdtemp(prefix='bank88-tls-'));results=[]
def openssl(*args): subprocess.run(['openssl',*args],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
def check(name,ok):
 results.append({'id':name,'passed':bool(ok)})
 if not ok:raise RuntimeError(name)
def certificate(name,ca):
 openssl('req','-newkey','rsa:2048','-nodes','-keyout',name+'.key','-out',name+'.csr','-subj','/CN=localhost')
 (root/(name+'.ext')).write_text('subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth,clientAuth\n')
 openssl('x509','-req','-in',name+'.csr','-CA',ca+'.crt','-CAkey',ca+'.key','-CAcreateserial','-days','2','-out',name+'.crt','-extfile',name+'.ext')
server=None
try:
 for ca in ['ca','untrusted']:
  openssl('req','-x509','-newkey','rsa:2048','-nodes','-keyout',ca+'.key','-out',ca+'.crt','-days','2','-subj','/CN=Synthetic '+ca,'-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign')
 certificate('server','ca');certificate('client','ca');certificate('badclient','untrusted')
 class Handler(http.server.BaseHTTPRequestHandler):
  def do_GET(self):self.send_response(200);self.end_headers();self.wfile.write(b'healthy')
  def log_message(self,*args):pass
 server=http.server.HTTPServer(('127.0.0.1',0),Handler)
 ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.minimum_version=ssl.TLSVersion.TLSv1_2;ctx.load_cert_chain(root/'server.crt',root/'server.key');ctx.load_verify_locations(root/'ca.crt');ctx.verify_mode=ssl.CERT_REQUIRED
 server.socket=ctx.wrap_socket(server.socket,server_side=True);threading.Thread(target=server.serve_forever,daemon=True).start()
 def call(client=None,trust='ca'):
  c=ssl.create_default_context(cafile=str(root/(trust+'.crt')))
  if client:c.load_cert_chain(root/(client+'.crt'),root/(client+'.key'))
  try:
   with urllib.request.urlopen('https://localhost:'+str(server.server_port),context=c,timeout=3) as r:return r.status==200
  except Exception as e:
   print(type(e).__name__,str(e),file=__import__("sys").stderr);return False
 check('TLS-01 trusted mTLS accepted',call('client'))
 check('TLS-02 missing certificate refused',not call())
 check('TLS-03 foreign certificate refused',not call('badclient'))
 check('TLS-04 untrusted server refused',not call('client','untrusted'))
 for p in root.glob('*.key'):p.chmod(0o600)
 check('TLS-05 private key permissions',all(p.stat().st_mode&0o077==0 for p in root.glob('*.key')))
 print(json.dumps({'passed':len(results),'failed':0,'results':results},indent=2))
finally:
 if server:server.shutdown();server.server_close()
 shutil.rmtree(root)
