#!/usr/bin/env python3
"""Resume HashiNet jobs without putting the bearer token in arguments or logs."""

import ipaddress
import hashlib
import hmac
import json
import os
import re
import secrets
import ssl
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        raise HTTPError(request.full_url, code, "Redirect refused", headers, None)


def main():
    origin = os.environ.get("HASHINET_APP_ORIGIN", "").rstrip("/")
    secret = os.environ.get("CRON_SECRET", "")
    url = urlsplit(origin)
    if (
        url.scheme != "https" or not url.hostname or url.username or url.password
        or url.path or url.query or url.fragment or len(secret) < 32
        or url.hostname == "localhost" or url.hostname.endswith(".localhost")
    ):
        raise ValueError("Configure the verified public app origin and scheduler secret.")
    try:
        address = ipaddress.ip_address(url.hostname)
    except ValueError:
        address = None
    if address is not None and not address.is_global:
        raise ValueError("The scheduler requires a public app origin.")
    endpoint = origin + "/api/jobs/network"
    opener = build_opener(HTTPSHandler(context=ssl.create_default_context()), NoRedirects())
    challenge = secrets.token_hex(32)
    proof_request = Request(endpoint, headers={
        "X-Hashinet-Scheduler-Challenge": challenge,
        "Accept": "application/json",
        "Cache-Control": "no-store",
    })
    with opener.open(proof_request, timeout=30) as response:
        body = response.read(4097)
        if response.status != 200 or len(body) > 4096:
            raise ValueError("Unexpected scheduler challenge response.")
        payload = json.loads(body)
        proof = payload.get("proof") if isinstance(payload, dict) else None
        expected = hmac.new(
            secret.encode("utf-8"),
            ("hashinet-network-scheduler-v1\n" + origin + "\n" + challenge).encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if (not isinstance(proof, str) or not re.fullmatch(r"[0-9a-f]{64}", proof)
                or not hmac.compare_digest(proof, expected)):
            raise ValueError("Scheduler challenge verification failed.")
    request = Request(endpoint, headers={
        "Authorization": "Bearer " + secret,
        "Accept": "application/json",
        "Cache-Control": "no-store",
    })
    with opener.open(request, timeout=240) as response:
        body = response.read(262145)
        if response.status != 200 or len(body) > 262144:
            raise ValueError("Unexpected scheduler response.")
        payload = json.loads(body)
        if not isinstance(payload, dict) or payload.get("processed") is not True:
            raise ValueError("The endpoint did not confirm processing.")
    print("HashiNet network jobs completed.")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        print(f"HashiNet network jobs failed: HTTP {error.code}.", file=sys.stderr)
        sys.exit(1)
    except (URLError, ValueError, OSError, TimeoutError):
        print("HashiNet network jobs failed; check the endpoint and server configuration.", file=sys.stderr)
        sys.exit(1)
