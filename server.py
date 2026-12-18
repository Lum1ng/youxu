#!/usr/bin/env python3
"""Loopback-only planner. Two atomic JSON files: current data and one latest backup."""
import argparse
import base64
import binascii
import copy
import datetime as dt
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import re
import signal
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

MAX_BYTES = 32 * 1024 * 1024
MAX_IMAGE_BYTES = 300 * 1024
APP_ID = 'youxu-local-files-v1'

class StoreError(Exception):
    pass

class Conflict(StoreError):
    def __init__(self, current):
        self.current = current
        super().__init__('另一个窗口已修改计划，请选择要保留的版本')

def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')

def validate_images(images):
    if images is None:
        return []
    if not isinstance(images, list) or len(images) > 5:
        raise StoreError('每条小步骤最多添加 5 张图片')
    result, ids = [], set()
    for image in images:
        if not isinstance(image, dict):
            raise StoreError('小步骤图片无效')
        ident, data = image.get('id'), image.get('data')
        if not isinstance(ident, str) or not ident or len(ident) > 128 or ident in ids or not isinstance(data, str) or len(data) > 4 * math.ceil(MAX_IMAGE_BYTES / 3) + 40:
            raise StoreError('小步骤图片无效或过大')
        match = re.fullmatch(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})', data)
        if not match:
            raise StoreError('小步骤图片格式无效')
        try:
            raw = base64.b64decode(match[2], validate=True)
        except (ValueError, binascii.Error):
            raise StoreError('小步骤图片内容无效')
        valid = (match[1] == 'png' and raw.startswith(b'\x89PNG\r\n\x1a\n')) or (match[1] == 'jpeg' and raw.startswith(b'\xff\xd8\xff')) or (match[1] == 'webp' and raw.startswith(b'RIFF') and raw[8:12] == b'WEBP')
        if not valid or len(raw) > MAX_IMAGE_BYTES:
            raise StoreError('小步骤图片内容无效或过大')
        ids.add(ident)
        result.append({'id': ident, 'data': data})
    return result

def validate_tasks(tasks):
    if not isinstance(tasks, list) or len(tasks) > 20000:
        raise StoreError('事项列表无效')
    result, ids = [], set()
    for index, task in enumerate(tasks):
        if not isinstance(task, dict):
            raise StoreError('事项内容无效')
        ident = task.get('id')
        if not isinstance(ident, str) or not ident or len(ident) > 128 or ident in ids:
            raise StoreError('事项编号无效或重复')
        ids.add(ident)
        title = task.get('title')
        date = task.get('startDate', task.get('date'))
        end_date = task.get('endDate', date)
        if not isinstance(title, str) or not title.strip() or len(title) > 1000:
            raise StoreError('事项标题无效')
        notes = task.get('notes', '')
        if not isinstance(notes, str) or len(notes) > 4000:
            raise StoreError('事项备注最多 4000 字')
        try:
            for value in (date, end_date):
                if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
                    raise ValueError()
                dt.date.fromisoformat(value)
            if end_date < date:
                raise ValueError()
        except ValueError:
            raise StoreError('事项日期无效')
        start, end = task.get('start'), task.get('end')
        start = '' if start is None else start
        end = '' if end is None else end
        if not all(isinstance(t, str) and (t == '' or re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', t)) for t in (start, end)) or (end_date == date and start and end and end <= start):
            raise StoreError('事项开始与结束时间无效')
        todos = task.get('todos')
        if not isinstance(todos, list) or len(todos) > 500:
            raise StoreError('待办列表无效')
        safe_todos, todo_ids = [], set()
        for todo in todos:
            if not isinstance(todo, dict):
                raise StoreError('待办内容无效')
            tid, text = todo.get('id'), todo.get('text')
            if not isinstance(tid, str) or not tid or len(tid) > 128 or tid in todo_ids or not isinstance(text, str) or len(text) > 2000:
                raise StoreError('待办内容无效或编号重复')
            images = validate_images(todo.get('images'))
            if not text.strip() and not images:
                raise StoreError('待办内容无效')
            todo_ids.add(tid)
            schedule = {}
            step_date = todo.get('startDate') or ''
            step_end_date = todo.get('endDate') or step_date
            step_start, step_end = todo.get('start') or '', todo.get('end') or ''
            if any((step_date, step_end_date, step_start, step_end)):
                try:
                    for value in (step_date, step_end_date):
                        if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
                            raise ValueError()
                        dt.date.fromisoformat(value)
                    if not date <= step_date <= step_end_date <= end_date:
                        raise ValueError()
                except ValueError:
                    raise StoreError('小步骤日期需要有效，并在所属事项日期范围内')
                if not all(isinstance(t, str) and (t == '' or re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', t)) for t in (step_start, step_end)) or (step_date == step_end_date and step_start and step_end and step_end <= step_start):
                    raise StoreError('小步骤开始与结束时间无效')
                schedule = {'startDate': step_date, 'endDate': step_end_date, 'start': step_start, 'end': step_end}
            safe_todos.append({'id': tid, 'text': text, 'done': bool(todo.get('done')), **({'images': images} if images else {}), **schedule})
        order = task.get('order', index)
        item = {'id': ident, 'title': title, 'date': date, 'startDate': date, 'endDate': end_date, 'start': start, 'end': end, 'color': task.get('color') if task.get('color') in ['green', 'blue', 'orange', 'purple'] else 'green', 'order': order if isinstance(order, (int, float)) and not isinstance(order, bool) and math.isfinite(order) else index, 'done': bool(task.get('done')), 'todos': safe_todos}
        stack_order = task.get('stackOrder')
        if isinstance(stack_order, (int, float)) and not isinstance(stack_order, bool) and math.isfinite(stack_order):
            item['stackOrder'] = stack_order
        if notes:
            item['notes'] = notes
        if isinstance(task.get('beforeDone'), list):
            item['beforeDone'] = [{'id': t['id'], 'done': bool(t.get('done'))} for t in task['beforeDone'] if isinstance(t, dict) and isinstance(t.get('id'), str)]
        result.append(item)
    # Rank is independent of completion, so undo restores the manual order.
    for index, task in enumerate(sorted(result, key=lambda t: (t.get('stackOrder', math.inf), t['date'], t['order'], t['id']))):
        task['stackOrder'] = index
    for date in {t['date'] for t in result}:
        for index, task in enumerate(sorted((t for t in result if t['date'] == date), key=lambda t: t['stackOrder'])):
            task['order'] = index
    return result

UNCHANGED = object()

def validate_daily_notes(notes):
    if not isinstance(notes, dict) or len(notes) > 20000:
        raise StoreError('每日小感想格式无效')
    result = {}
    for date, text in notes.items():
        try:
            if not isinstance(date, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
                raise ValueError()
            dt.date.fromisoformat(date)
        except ValueError:
            raise StoreError('小感想日期无效')
        if not isinstance(text, str) or len(text) > 20000:
            raise StoreError('每天的小感想最多 20000 字')
        if text.strip():
            result[date] = text
    return result

def decode_document(raw):
    try:
        value = json.loads(raw)
        if value.get('version') != 1 or type(value.get('revision')) is not int or value['revision'] < 0 or not isinstance(value.get('updatedAt'), str):
            raise ValueError()
        value['tasks'] = validate_tasks(value.get('tasks'))
        value['dailyNotes'] = validate_daily_notes(value.get('dailyNotes', {}))
        return value
    except (ValueError, TypeError, AttributeError, StoreError):
        raise StoreError('数据文件无法读取。请通过「自动备份」恢复最新备份，原文件已保留。')

class PlanStore:
    def __init__(self, directory):
        self.directory = Path(directory).expanduser().resolve()
        self.backup_directory = self.directory / '备份'
        self.path = self.directory / '计划.json'
        self.backup_path = self.backup_directory / '最新备份.json'
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.backup_directory.mkdir(mode=0o700, exist_ok=True)
        self.lock = threading.RLock()

    def _atomic_write(self, path, document):
        raw = (json.dumps(document, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode('utf-8')
        if len(raw) > MAX_BYTES:
            raise StoreError('计划内容过大，请先导出并精简事项')
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.youxu-', suffix='.tmp', delete=False) as handle:
                temporary = handle.name
                handle.write(raw)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, path)
            temporary = None
            directory_fd = os.open(str(path.parent), os.O_RDONLY)
            try:
                os.fsync(directory_fd)
            finally:
                os.close(directory_fd)
        finally:
            if temporary and os.path.exists(temporary):
                os.unlink(temporary)

    def _load(self):
        if not self.path.exists():
            if self.backup_path.exists():
                raise StoreError('找不到主数据文件，已保留最新备份。请点「自动备份」恢复。')
            initial = {'version': 1, 'revision': 0, 'updatedAt': now(), 'tasks': [], 'dailyNotes': {}}
            self._atomic_write(self.backup_path, initial)
            self._atomic_write(self.path, initial)
        document = decode_document(self.path.read_bytes())
        try:
            backup = decode_document(self.backup_path.read_bytes())
        except (FileNotFoundError, StoreError):
            backup = None
        if backup is None or backup['revision'] < document['revision']:
            self._atomic_write(self.backup_path, document)
        return document

    def read(self):
        with self.lock:
            return copy.deepcopy(self._load())

    def save(self, base_revision, tasks, daily_notes=UNCHANGED):
        safe = validate_tasks(tasks)
        safe_notes = validate_daily_notes(daily_notes) if daily_notes is not UNCHANGED else UNCHANGED
        with self.lock:
            current = self._load()
            if type(base_revision) is not int or base_revision != current['revision']:
                raise Conflict(current)
            document = {'version': 1, 'revision': current['revision'] + 1, 'updatedAt': now(), 'tasks': safe, 'dailyNotes': current['dailyNotes'] if safe_notes is UNCHANGED else safe_notes}
            # Save the recovery copy first; report success only once both files are durable.
            self._atomic_write(self.backup_path, document)
            self._atomic_write(self.path, document)
            return copy.deepcopy(document)

    def backup_info(self):
        with self.lock:
            backup = None
            if self.backup_path.exists():
                try:
                    value = decode_document(self.backup_path.read_bytes())
                    backup = {'revision': value['revision'], 'updatedAt': value['updatedAt'], 'taskCount': len(value['tasks']), 'noteCount': len(value['dailyNotes']), 'bytes': self.backup_path.stat().st_size, 'digest': hashlib.sha256(self.backup_path.read_bytes()).hexdigest()}
                except StoreError:
                    pass
            return {'dataPath': str(self.path), 'backupPath': str(self.backup_path), 'backup': backup}

    def restore(self, base_revision, backup_digest):
        with self.lock:
            if not self.backup_path.exists():
                raise StoreError('暂时没有可恢复的备份')
            raw = self.backup_path.read_bytes()
            if hashlib.sha256(raw).hexdigest() != backup_digest:
                raise StoreError('备份已被另一个窗口更新，请重新查看后再恢复')
            backup = decode_document(raw)
            try:
                current = self._load()
            except StoreError:
                current = None
            if current is not None and base_revision != current['revision']:
                raise Conflict(current)
            if current is None and base_revision is not None:
                raise StoreError('主文件状态已变化，请重新打开备份信息再恢复')
            revision = max(current['revision'] if current else 0, backup['revision']) + 1
            document = {'version': 1, 'revision': revision, 'updatedAt': now(), 'tasks': backup['tasks'], 'dailyNotes': backup['dailyNotes']}
            self._atomic_write(self.backup_path, document)
            self._atomic_write(self.path, document)
            return document

class Handler(SimpleHTTPRequestHandler):
    store = None
    web_root = None
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(self.web_root), **kwargs)
    def log_message(self, *args):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()
    def _json(self, payload, status=200):
        raw = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
    def _host_ok(self):
        port = self.server.server_address[1]
        return self.headers.get('Host') in ('127.0.0.1:' + str(port), 'localhost:' + str(port))
    def _write_ok(self):
        return self._host_ok() and self.headers.get('Origin') == 'http://' + self.headers.get('Host', '') and self.headers.get('Sec-Fetch-Site') != 'cross-site'
    def _body(self):
        if not self.headers.get('Content-Type', '').lower().startswith('application/json'):
            raise StoreError('请求格式无效')
        try:
            length = int(self.headers.get('Content-Length', '-1'))
            if length < 0 or length > MAX_BYTES:
                raise StoreError('请求内容过大或无效')
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError()
            return payload
        except (ValueError, TypeError):
            raise StoreError('请求内容无效')
    def do_GET(self):
        if not self._host_ok():
            return self._json({'error': '仅允许本机访问'}, 403)
        route = urlsplit(self.path).path
        try:
            if route == '/api/health':
                return self._json({'app': APP_ID, 'version': 7, 'pid': os.getpid()})
            if route == '/api/session':
                return self._json({'user': {'id': 'local-file-owner', 'name': '仅保存在本机'}})
            if route == '/api/plan':
                return self._json(self.store.read())
            if route == '/api/backup-info':
                return self._json(self.store.backup_info())
            if route == '/api/backup-download':
                with self.store.lock:
                    raw = self.store.backup_path.read_bytes()
                    decode_document(raw)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Content-Disposition', 'attachment; filename="youxu-latest-backup.json"')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                return self.wfile.write(raw)
            if route.startswith('/api/'):
                return self._json({'error': '接口不存在'}, 404)
            return super().do_GET()
        except (OSError, StoreError) as error:
            return self._json({'error': str(error)}, 503)
    def do_PUT(self):
        return self._mutate(False)
    def do_POST(self):
        return self._mutate(True)
    def _mutate(self, restore):
        if not self._write_ok():
            return self._json({'error': '仅允许从本机工具页面保存'}, 403)
        if self.headers.get('X-Youxu-Client') != '7':
            return self._json({'error': '本地工具已更新，请刷新页面后继续保存。未保存的修改仍保留在此窗口。'}, 426)
        expected = '/api/restore' if restore else '/api/plan'
        if urlsplit(self.path).path != expected:
            return self._json({'error': '接口不存在'}, 404)
        try:
            body = self._body()
            result = self.store.restore(body.get('baseRevision'), body.get('backupDigest')) if restore else self.store.save(body.get('baseRevision'), body.get('tasks'), body.get('dailyNotes', UNCHANGED))
            return self._json({'revision': result['revision'], 'updatedAt': result['updatedAt']})
        except Conflict as error:
            return self._json({'error': str(error), 'current': error.current}, 409)
        except StoreError as error:
            return self._json({'error': str(error)}, 400)
        except OSError:
            return self._json({'error': '文件保存失败，请检查磁盘空间或文件夹权限。此窗口的修改仍会暂存在浏览器。'}, 503)

def make_server(port, data_dir, web_dir=None):
    class LocalHandler(Handler):
        store = PlanStore(data_dir)
        web_root = Path(web_dir) if web_dir else Path(__file__).resolve().parent / 'web'
    return ThreadingHTTPServer(('127.0.0.1', port), LocalHandler)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=18765)
    parser.add_argument('--data-dir', default=str(Path.home() / 'Documents' / '有序时间管理数据'))
    args = parser.parse_args()
    directory = Path(args.data_dir).expanduser()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / '.service.lock').open('a') as guard:
        try:
            fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit('本机已有一个自动保存服务正在使用这个数据目录。')
        server = make_server(args.port, directory)
        signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=server.shutdown, daemon=True).start())
        print('有序本机版：http://127.0.0.1:' + str(server.server_address[1]), flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            with server.RequestHandlerClass.store.lock:
                server.server_close()

if __name__ == '__main__':
    main()
