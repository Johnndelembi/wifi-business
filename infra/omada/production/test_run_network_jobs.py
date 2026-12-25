import hashlib
import hmac
import importlib.util
import io
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "run_network_jobs", Path(__file__).with_name("run-network-jobs.py")
)
jobs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(jobs)
SECRET = "s" * 32


class Response(io.BytesIO):
    status = 200


class FakeOpener:
    def __init__(self, valid=True, proof_origin="https://example.com"):
        self.requests = []
        self.valid = valid
        self.proof_origin = proof_origin

    def open(self, request, timeout):
        self.requests.append(request)
        if len(self.requests) == 1:
            nonce = request.get_header("X-hashinet-scheduler-challenge")
            proof = hmac.new(
                SECRET.encode(), ("hashinet-network-scheduler-v1\n" + self.proof_origin + "\n" + nonce).encode(),
                hashlib.sha256,
            ).hexdigest() if self.valid else "0" * 64
            return Response(json.dumps({"proof": proof}).encode())
        return Response(b'{"processed":true}')


class SchedulerTest(unittest.TestCase):
    def run_client(self, opener):
        with patch.dict(os.environ, {"HASHINET_APP_ORIGIN": "https://example.com", "CRON_SECRET": SECRET}), \
                patch.object(jobs, "build_opener", return_value=opener):
            jobs.main()

    def test_sends_secret_only_after_valid_proof(self):
        opener = FakeOpener()
        self.run_client(opener)
        self.assertEqual(len(opener.requests), 2)
        self.assertIsNone(opener.requests[0].get_header("Authorization"))
        self.assertEqual(opener.requests[1].get_header("Authorization"), "Bearer " + SECRET)

    def test_bad_proof_never_receives_secret(self):
        opener = FakeOpener(valid=False)
        with self.assertRaises(ValueError):
            self.run_client(opener)
        self.assertEqual(len(opener.requests), 1)
        self.assertIsNone(opener.requests[0].get_header("Authorization"))

    def test_proof_from_another_origin_never_receives_secret(self):
        opener = FakeOpener(proof_origin="https://other.example.com")
        with self.assertRaises(ValueError):
            self.run_client(opener)
        self.assertEqual(len(opener.requests), 1)
        self.assertIsNone(opener.requests[0].get_header("Authorization"))

    def test_refuses_redirect(self):
        with self.assertRaises(jobs.HTTPError):
            jobs.NoRedirects().redirect_request(
                jobs.Request("https://example.com"), None, 302, "Found", {}, "https://other.example"
            )


if __name__ == "__main__":
    unittest.main()
