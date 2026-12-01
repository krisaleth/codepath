import ctypes
import json
import os
import selectors
import signal
import subprocess
import sys
import time
import traceback
from pathlib import Path


RUNTIMES = {
    'python3': ('/tmp/main.py', None, [sys.executable, '-I', '-B', '-u', '-X', 'utf8', '/tmp/main.py']),
    'javascript': ('/tmp/main.cjs', ['node', '--check', '/tmp/main.cjs'], ['node', '/tmp/main.cjs']),
    'cpp17': ('/tmp/main.cpp', ['g++', '-std=c++17', '-O2', '-pipe', '/tmp/main.cpp', '-o', '/tmp/program'], ['/tmp/program']),
    'c11': ('/tmp/main.c', ['gcc', '-std=c11', '-O2', '-pipe', '/tmp/main.c', '-lm', '-o', '/tmp/program'], ['/tmp/program']),
    'cpp20': ('/tmp/main.cpp', ['g++', '-std=c++20', '-O2', '-pipe', '/tmp/main.cpp', '-o', '/tmp/program'], ['/tmp/program']),
    'ruby': ('/tmp/main.rb', ['ruby', '--disable=gems', '-c', '/tmp/main.rb'], ['ruby', '--disable=gems', '/tmp/main.rb']),
    'lua54': ('/tmp/main.lua', ['luac5.4', '-p', '/tmp/main.lua'], ['lua5.4', '/tmp/main.lua']),
}


def oom_count():
    try:
        fields = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        return int(fields.get('oom_kill', 0))
    except OSError:
        return 0


def peak_kb():
    for name in ('/sys/fs/cgroup/memory.peak', '/sys/fs/cgroup/memory/memory.max_usage_in_bytes'):
        try:
            return int(Path(name).read_text()) // 1024
        except (OSError, ValueError):
            continue
    return None


def execute(args, stdin, timeout, output_limit, exit_error):
    oom_before = oom_count()
    start = time.monotonic()
    deadline = start + timeout
    out, err = bytearray(), bytearray()
    with subprocess.Popen(args, stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          cwd='/tmp', start_new_session=True) as child, selectors.DefaultSelector() as poll:
        poll.register(child.stdout, selectors.EVENT_READ, out)
        poll.register(child.stderr, selectors.EVENT_READ, err)
        verdict = 'OK'
        try:
            while poll.get_map():
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise subprocess.TimeoutExpired(args, timeout)
                for event, _ in poll.select(remaining):
                    chunk = os.read(event.fd, 8192)
                    if not chunk:
                        poll.unregister(event.fd)
                        continue
                    capacity = output_limit - len(out) - len(err)
                    event.data.extend(chunk[:capacity])
                    if len(chunk) > capacity:
                        verdict = 'OUTPUT_LIMIT_EXCEEDED'
                        break
                if verdict != 'OK':
                    break
            if verdict == 'OK' and child.wait(timeout=max(0, deadline - time.monotonic())) != 0:
                verdict = exit_error
        except subprocess.TimeoutExpired:
            verdict = 'TIME_LIMIT_EXCEEDED'
        finally:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        if oom_count() > oom_before:
            verdict = 'MEMORY_LIMIT_EXCEEDED'
    return verdict, bytes(out), bytes(err), round((time.monotonic() - start) * 1000)


def send(verdict, stdout=b'', stderr=b'', duration=0):
    output = {
        'resultType': verdict, 'stdout': stdout.decode('utf-8', 'replace'), 'stderr': stderr.decode('utf-8', 'replace'),
        'executionTimeMs': duration, 'memoryUsedKb': peak_kb(),
    }
    if verdict == 'COMPILE_ERROR':
        output['compileMessage'] = output['stderr']
    sys.stdout.write(json.dumps(output, ensure_ascii=False) + '\n')


def main():
    # Prevent the program from opening the supervisor's private result pipe through procfs.
    if ctypes.CDLL(None, use_errno=True).prctl(4, 0, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), 'PR_SET_DUMPABLE failed')
    request = json.load(sys.stdin)
    language, code = request['language'], request['code']
    limits = request['limits']
    output_limit = limits['outputLimitBytes']
    source, compiler, program = RUNTIMES[language]
    Path(source).write_text(code, encoding='utf-8')
    if language == 'python3':
        try:
            compile(code, source, 'exec')
        except SyntaxError as error:
            diagnostic = ''.join(traceback.format_exception_only(type(error), error)).encode('utf-8')
            send('COMPILE_ERROR', stderr=diagnostic[:output_limit])
            return
    elif compiler:
        verdict, out, err, duration = execute(compiler, subprocess.DEVNULL, 8, output_limit, 'COMPILE_ERROR')
        if verdict != 'OK':
            send(verdict, out, err, duration)
            return

    Path('/tmp/input').write_bytes(request.get('stdin', '').encode('utf-8'))
    with open('/tmp/input', 'rb') as stdin:
        send(*execute(program, stdin, limits['timeLimitMs'] / 1000, output_limit, 'RUNTIME_ERROR'))


main()
