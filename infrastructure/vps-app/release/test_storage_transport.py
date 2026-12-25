import json
import subprocess
import unittest
from unittest.mock import patch
from policy import ReleaseError
from storage_prepare import STORAGE_IMAGE, bucket_transport, ensure_private_buckets, LIMITS, MIMES

CID = 'a'*64
KEY = 'not-a-real-key-qa-test'
INFO = f'{CID} {STORAGE_IMAGE} true rikaz-supabase_default'


def response(data):
    return subprocess.CompletedProcess([],0,stdout=data.encode())


@patch('storage_prepare.subprocess.run')
class PrivateTransportTests(unittest.TestCase):
    def test_fixed_endpoint_and_no_credential_in_arguments_or_input(self,run):
        run.side_effect=[response(INFO),response('{"status":200,"body":[]}')]
        transport=bucket_transport(KEY)
        self.assertEqual(transport('/bucket','GET',None)['status'],200)
        args,kwargs=run.call_args
        self.assertEqual(args[0][:4],['docker','exec','-i',CID])
        self.assertNotIn(KEY,str(run.call_args_list))
        self.assertNotIn('https://',args[0][-1])
        self.assertIn("hostname: '127.0.0.1', port: 5000, path: '/bucket'",args[0][-1])
        self.assertTrue(kwargs['check'])

    def test_invalid_target_never_runs_client(self,run):
        for info in [INFO.replace(' true ',' false '), INFO.replace('rikaz-supabase_default','host'),
                     INFO.replace(CID,'invalid'), INFO.replace(STORAGE_IMAGE,'unexpected')]:
            run.return_value=response(info)
            with self.assertRaises(ReleaseError):bucket_transport(KEY)
        with self.assertRaises(ReleaseError):bucket_transport(KEY,container='other')
        with self.assertRaises(ReleaseError):bucket_transport('')
        self.assertEqual(run.call_count,4)

    def test_refuses_unapproved_operations(self,run):
        run.return_value=response(INFO)
        client=bucket_transport(KEY)
        for args in [('/object','GET',None),('/bucket','DELETE',None),('/bucket','GET',{}),
                     ('/bucket','POST',{'id':'extra'}),('/bucket','POST',{'id':'au-files','public':True})]:
            with self.assertRaises(ReleaseError):client(*args)
        self.assertEqual(run.call_count,1)

    def test_no_redirect_and_no_public_fallback(self,run):
        for failure in [response('{"status":307}'),response('invalid'),subprocess.TimeoutExpired('docker',15)]:
            run.reset_mock()
            run.side_effect=[response(INFO),failure]
            with self.assertRaises(ReleaseError):bucket_transport(KEY)('/bucket','GET',None)
            self.assertEqual(run.call_count,2)

    def test_filtered_or_incomplete_inventory_fails_before_post(self,run):
        definitions=[dict(id=k,public=False,file_size_limit=v,allowed_mime_types=sorted(MIMES[k])) for k,v in LIMITS.items()]
        run.side_effect=[response(INFO),response('{"status":200,"body":[]}')]
        with self.assertRaisesRegex(ReleaseError,'inventory_mismatch'):
            ensure_private_buckets(definitions,bucket_transport(KEY),existing_ids={'avatars'})
        self.assertEqual(run.call_count,2)
