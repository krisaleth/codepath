#!/bin/bash
set -euo pipefail

# Delegate controllers in the worker's private cgroup namespace.
cd /sys/fs/cgroup
mkdir -p judge0-control judge0-boxes
printf '0\n' > judge0-control/cgroup.procs
printf '%s\n' '+cpu +cpuset +memory +pids' > cgroup.subtree_control
printf '%s\n' '+cpu +cpuset +memory +pids' > judge0-boxes/cgroup.subtree_control
isolate --cg -b 0 --cleanup
isolate --cg -b 0 --init
isolate --cg -b 0 --cleanup

cd /api
exec setpriv --reuid=judge0 --regid=judge0 --init-groups ./scripts/workers
