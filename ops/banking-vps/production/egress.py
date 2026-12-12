"""Dedicated UID egress: private database only; no bank, Internet or DNS."""
import ipaddress,json,pathlib,pwd,subprocess,sys
assert len(sys.argv)==1
uid=pwd.getpwnam('rikaz-bank-production').pw_uid
d=json.loads(subprocess.check_output(['docker','inspect','supabase-db']))[0]
assert not d['HostConfig'].get('PortBindings')
address=d['NetworkSettings']['Networks']['rikaz-supabase_default']['IPAddress']
assert ipaddress.ip_address(address).is_private
# Atomic replacement of this table only; all existing firewall tables remain intact.
exists=subprocess.run(['nft','list','table','inet','rikaz_bank_production'],capture_output=True).returncode==0
text=('delete table inet rikaz_bank_production\n'if exists else'')+f'''table inet rikaz_bank_production {{
 chain output {{ type filter hook output priority 0; policy accept;
  meta skuid {uid} ip daddr {address} tcp dport 5432 accept
  meta skuid {uid} counter reject
 }}
}}
'''
subprocess.run(['nft','--check','-f','-'],input=text,text=True,capture_output=True,check=True)
subprocess.run(['nft','-f','-'],input=text,text=True,capture_output=True,check=True)
