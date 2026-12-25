#!/usr/bin/env python3
"""Take a clean Omada instance snapshot without printing controller contents."""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import tarfile


def docker(*arguments):
    result = subprocess.run(
        ["docker", *arguments], capture_output=True, text=True, check=False
    )
    if result.returncode:
        raise RuntimeError("A Docker backup operation failed; controller data was preserved.")
    return result.stdout.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", required=True, type=Path)
    parser.add_argument("--container", default="hashinet-omada-controller")
    parser.add_argument("--keep-stopped", action="store_true")
    arguments = parser.parse_args()
    destination = arguments.destination.expanduser().resolve()
    if destination == Path("/") or destination == Path.home():
        raise RuntimeError("Choose a dedicated backup directory.")
    destination.mkdir(parents=True, exist_ok=True, mode=0o700)
    destination.chmod(0o700)
    state = json.loads(docker("inspect", arguments.container))[0]
    running = state["State"]["Running"] is True
    image = state["Image"]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    target = destination / f"omada-instance-{stamp}.tar.gz"
    partial = target.with_suffix(target.suffix + ".partial")
    complete = False
    try:
        if running:
            docker("stop", "--time", "120", arguments.container)
        descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "wb") as output:
            result = subprocess.run(
                [
                    "docker", "run", "--rm", "--network", "none", "--user", "0",
                    "--volumes-from", arguments.container + ":ro",
                    "--entrypoint", "/bin/tar", image,
                    "-C", "/opt/tplink/EAPController", "-czf", "-", "data", "logs",
                ],
                stdin=subprocess.DEVNULL,
                stdout=output,
                stderr=subprocess.PIPE,
                check=False,
            )
            output.flush()
            os.fsync(output.fileno())
        if result.returncode:
            raise RuntimeError("Snapshot failed; the original volumes were preserved.")
        with tarfile.open(partial, "r:gz") as archive:
            if not any(member.name.startswith("data/db/") for member in archive):
                raise RuntimeError("Snapshot validation failed: database files are missing.")
        partial.replace(target)
        complete = True
    finally:
        if running and (not arguments.keep_stopped or not complete):
            docker("start", arguments.container)
    print(json.dumps({
        "backup": str(target),
        "bytes": target.stat().st_size,
        "controller_kept_stopped": running and arguments.keep_stopped,
        "original_volumes_preserved": True,
    }))


if __name__ == "__main__":
    main()
