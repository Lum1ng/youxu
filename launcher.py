#!/usr/bin/env python3
"""User-launched desktop entry point; no external service or account required."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

PORT = 18765
VERSION = 6
URL = 'http://127.0.0.1:' + str(PORT)
ROOT = Path(__file__).resolve().parent
DATA = Path.home() / 'Documents' / '有序时间管理数据'

def health():
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(URL + '/api/health', timeout=1) as response:
        return json.load(response)

def stop_previous_service(info):
    # Only replace this app's own server, never an unrelated process on the same port.
    pids = subprocess.check_output([shutil.which('lsof') or '/usr/sbin/lsof', '-nP', '-tiTCP:' + str(PORT), '-sTCP:LISTEN'], text=True).split()
    if len(set(pids)) != 1:
        raise SystemExit('无法确认旧版本地服务，请保留此提示并联系处理。')
    pid = int(pids[0])
    # macOS ps escapes Chinese bundle names under the C locale. Keep exact-path
    # verification reliable without relaxing which service may be replaced.
    command = subprocess.check_output(['/bin/ps', '-p', str(pid), '-o', 'command='], text=True, env={**os.environ, 'LC_ALL': 'en_US.UTF-8'})
    owner = subprocess.check_output(['/bin/ps', '-p', str(pid), '-o', 'uid='], text=True).strip()
    known_servers = {str(ROOT / 'server.py'), str(Path.home() / 'Desktop' / '有序时间管理' / '程序' / 'server.py')}
    if not any(path in command for path in known_servers) or owner != str(os.getuid()):
        raise SystemExit('端口正在由其他程序使用，未停止任何程序。')
    if info.get('pid') and info['pid'] != pid:
        raise SystemExit('本地服务状态发生变化，请重新双击启动入口。')
    os.kill(pid, signal.SIGTERM)
    for _ in range(50):
        try:
            health()
        except (OSError, ValueError, urllib.error.URLError):
            return
        time.sleep(0.1)
    raise SystemExit('旧版服务尚未退出，请稍后重新双击启动入口。')

def main():
    chrome_paths = [Path('/Applications/Google Chrome.app'), Path.home() / 'Applications' / 'Google Chrome.app']
    if not any(path.is_dir() for path in chrome_paths):
        raise SystemExit('没有找到 Google Chrome。请先安装 Chrome 后再打开有序。')
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    running = None
    try:
        running = health()
    except (OSError, ValueError, urllib.error.URLError):
        pass
    if running and running.get('app') != 'youxu-local-files-v1':
        raise SystemExit('本机端口 18765 已被其他程序占用，请保留此提示并联系处理。')
    if running and running.get('version') != VERSION:
        stop_previous_service(running)
        running = None
    if not running:
        with (DATA / '运行日志.log').open('w') as log:
            process = subprocess.Popen([sys.executable, str(ROOT / 'server.py'), '--port', str(PORT), '--data-dir', str(DATA)], stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        for _ in range(60):
            if process.poll() is not None:
                raise SystemExit('启动失败。请查看「文稿/有序时间管理数据/运行日志.log」。')
            try:
                info=health()
                if info.get('app') == 'youxu-local-files-v1' and info.get('version') == VERSION:
                    break
            except (OSError, ValueError, urllib.error.URLError):
                pass
            time.sleep(0.1)
        else:
            raise SystemExit('本地服务启动超时，请重新双击启动入口。')
    subprocess.run(['open', '-a', 'Google Chrome', URL], check=True)
    print('已打开有序。每次修改自动保存到文稿文件夹，并覆盖一份最新版备份。')
    print('可以关闭此终端窗口；退出浏览器也不会删除已保存的数据。')

if __name__ == '__main__':
    main()
