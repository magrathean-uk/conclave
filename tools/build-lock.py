import fcntl
import os
import sys

# Keep one advisory lock through compilation and the final swap. The kernel
# releases it when the holder exits, including after an interruption.
os.makedirs('dist', exist_ok=True)
with open('dist/.build.lock', 'a') as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    os.set_inheritable(lock.fileno(), True)
    os.execv(sys.argv[1], sys.argv[1:])
