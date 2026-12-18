import importlib.util
import base64
import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('local_server', Path(__file__).parents[1] / 'server.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

def item(title='保存到电脑的事项'):
    return {'id': 'one', 'title': title, 'date': '2026-12-02', 'start': '09:00', 'end': '10:00', 'color': 'green', 'order': 0, 'done': False, 'todos': [{'id': 'todo-one', 'text': '测试自动备份', 'done': False}]}

def image():
    return {'id':'picture', 'data':'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9u0AAAAASUVORK5CYII='}

class ImageTests(unittest.TestCase):
    def test_image_only_todo_roundtrips_to_disk_and_single_latest_backup(self):
        with tempfile.TemporaryDirectory() as directory:
            store=module.PlanStore(directory);store.read()
            task=item();task['todos'][0].update(text='',images=[image()])
            store.save(0,[task]);loaded=module.PlanStore(directory).read()
            self.assertEqual(loaded['tasks'][0]['todos'][0]['images'],[image()])
            self.assertEqual(store.path.read_bytes(),store.backup_path.read_bytes())
            digest=store.backup_info()['backup']['digest'];store.path.write_text('{broken')
            self.assertEqual(store.restore(None,digest)['tasks'][0]['todos'][0]['images'],[image()])
            self.assertEqual(len(list(Path(directory).rglob('*.json'))),2)
    def test_invalid_image_is_rejected_without_altering_saved_plan(self):
        with tempfile.TemporaryDirectory() as directory:
            store=module.PlanStore(directory);store.read();before=store.path.read_bytes()
            for data in ['https://example.com/image.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,aGVsbG8=', 'data:image/png;base64,???']:
                task=item();task['todos'][0]['images']=[{**image(),'data':data}]
                with self.assertRaises(module.StoreError):store.save(0,[task])
            self.assertEqual(store.path.read_bytes(),before)
    def test_image_limits_and_larger_than_old_text_only_plan_are_supported(self):
        with self.assertRaises(module.StoreError):module.validate_images([image()]*2)
        with self.assertRaises(module.StoreError):module.validate_images([{**image(),'id':str(i)} for i in range(6)])
        raw=b'\x89PNG\r\n\x1a\n'+b'\0'*(module.MAX_IMAGE_BYTES-8)
        large='data:image/png;base64,'+base64.b64encode(raw).decode()
        tasks=[]
        for i in range(4):
            task=item();task['id']=str(i);task['todos'][0]['images']=[{'id':str(j),'data':large} for j in range(5)];tasks.append(task)
        with tempfile.TemporaryDirectory() as directory:
            store=module.PlanStore(directory);store.read();store.save(0,tasks)
            self.assertGreater(store.path.stat().st_size,4*1024*1024)
            self.assertEqual(len(store.read()['tasks']),4)
        with self.assertRaises(module.StoreError):module.validate_images([{**image(),'data':'data:image/png;base64,'+base64.b64encode(raw+b'\0').decode()}])

class StoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.store = module.PlanStore(self.temp.name)
    def test_notes_roundtrip_with_tasks_backup_restart_and_restore(self):
        self.store.read()
        notes={'2026-12-18':'  一点小发现 👑\n第二行\n','2026-12-19':'另一日'}
        saved=self.store.save(0,[item()],notes)
        self.assertEqual(module.PlanStore(self.temp.name).read()['dailyNotes'],notes)
        self.assertEqual(self.store.path.read_bytes(),self.store.backup_path.read_bytes())
        self.assertEqual(self.store.backup_info()['backup']['noteCount'],2)
        digest=self.store.backup_info()['backup']['digest'];self.store.path.write_text('{corrupt')
        restored=self.store.restore(None,digest)
        self.assertEqual(restored['dailyNotes'],notes);self.assertEqual(restored['tasks'],saved['tasks'])
        self.assertEqual(len(list(Path(self.temp.name).rglob('*.json'))),2)
    def test_legacy_plan_and_task_only_saves_preserve_notes(self):
        self.store.read();self.store.save(0,[],{'2026-12-18':'保留的小感想'})
        self.assertEqual(self.store.save(1,[item()])['dailyNotes'],{'2026-12-18':'保留的小感想'})
        legacy={'version':1,'revision':0,'updatedAt':module.now(),'tasks':[item()]}
        self.assertEqual(module.decode_document(json.dumps(legacy).encode())['dailyNotes'],{})
    def test_invalid_notes_do_not_change_primary_or_backup(self):
        self.store.read();before=self.store.path.read_bytes()
        for notes in [None,[],{'2026-02-30':'x'},{'0000-01-01':'x'},{'2026-12-18':42},{'2026-12-18':'x'*20001}]:
            with self.assertRaises(module.StoreError):self.store.save(0,[],notes)
            self.assertEqual(self.store.path.read_bytes(),before);self.assertEqual(self.store.backup_path.read_bytes(),before)
    def test_clearing_one_note_keeps_other_days_and_conflicts_include_notes(self):
        self.store.read();self.store.save(0,[],{'2026-12-18':'第一日','2026-12-19':'第二日'})
        saved=self.store.save(1,[],{'2026-12-18':' \n','2026-12-19':'第二日'})
        self.assertEqual(saved['dailyNotes'],{'2026-12-19':'第二日'})
        with self.assertRaises(module.Conflict) as error:self.store.save(1,[],{})
        self.assertEqual(error.exception.current['dailyNotes'],saved['dailyNotes'])
    def test_cross_date_priority_survives_save_restart_and_single_backup(self):
        self.store.read()
        wide={**item('跨天事项'),'id':'wide','date':'2026-12-14','startDate':'2026-12-14','endDate':'2026-12-18','stackOrder':1}
        friday={**item('周五优先事项'),'id':'friday','date':'2026-12-18','stackOrder':0}
        saved=self.store.save(0,[wide,friday])
        loaded=module.PlanStore(self.temp.name).read()
        self.assertEqual([(t['id'],t['stackOrder']) for t in loaded['tasks']],[('wide',1),('friday',0)])
        self.assertEqual(loaded['tasks'],saved['tasks'])
        self.assertEqual(self.store.path.read_bytes(),self.store.backup_path.read_bytes())
        self.assertEqual(loaded['tasks'][0]['startDate'],'2026-12-14')
        self.assertEqual(loaded['tasks'][0]['endDate'],'2026-12-18')
    def test_legacy_priority_migration_and_nonfinite_ranks_are_safe(self):
        early={**item('早日期'),'id':'early','date':'2026-12-14','stackOrder':float('nan')}
        late={**item('晚日期'),'id':'late','date':'2026-12-18','stackOrder':float('inf')}
        loaded=module.validate_tasks([late,early])
        self.assertEqual([(t['id'],t['stackOrder']) for t in loaded],[('late',1),('early',0)])
    def test_repeated_saves_leave_exactly_current_and_latest_backup(self):
        revision = self.store.read()['revision']
        for index in range(40):
            doc = self.store.save(revision, [item(str(index))])
            revision = doc['revision']
        self.assertEqual(len(list(Path(self.temp.name).rglob('*.json'))), 2)
        self.assertEqual(self.store.path.read_bytes(), self.store.backup_path.read_bytes())
        self.assertEqual(module.PlanStore(self.temp.name).read()['tasks'][0]['title'], '39')
        self.assertFalse(list(Path(self.temp.name).rglob('*.tmp')))
    def test_latest_backup_can_restore_corrupt_primary(self):
        self.store.read()
        saved = self.store.save(0, [item()])
        digest = self.store.backup_info()['backup']['digest']
        self.store.path.write_text('{partial', encoding='utf8')
        with self.assertRaises(module.StoreError): self.store.read()
        restored = self.store.restore(None, digest)
        self.assertEqual(restored['tasks'], saved['tasks'])
        self.assertEqual(self.store.read()['revision'], 2)
    def test_missing_primary_does_not_reset_valid_backup(self):
        self.store.read()
        self.store.save(0, [item()])
        digest = self.store.backup_info()['backup']['digest']
        self.store.path.unlink()
        with self.assertRaises(module.StoreError): self.store.read()
        self.assertEqual(self.store.restore(None, digest)['tasks'][0]['title'], item()['title'])
    def test_stale_window_cannot_overwrite_newer_save(self):
        self.store.read()
        self.store.save(0, [item('newer')])
        with self.assertRaises(module.Conflict): self.store.save(0, [])
        self.assertEqual(self.store.read()['tasks'][0]['title'], 'newer')
    def test_invalid_import_does_not_modify_files(self):
        self.store.read()
        original = self.store.path.read_bytes()
        with self.assertRaises(module.StoreError): self.store.save(0, [{**item(), 'date': '2026-02-30'}])
        self.assertEqual(self.store.path.read_bytes(), original)
    def test_write_failure_preserves_complete_primary_and_recovery_copy(self):
        self.store.read()
        original = self.store._atomic_write
        def fail_primary(path, document):
            if path == self.store.path: raise OSError('simulated disk error')
            original(path, document)
        with patch.object(self.store, '_atomic_write', side_effect=fail_primary):
            with self.assertRaises(OSError): self.store.save(0, [item('new data')])
        self.assertEqual(self.store.read()['revision'], 0)
        self.assertEqual(module.decode_document(self.store.backup_path.read_bytes())['tasks'][0]['title'], 'new data')
        self.assertFalse(list(Path(self.temp.name).rglob('*.tmp')))
    def test_missing_backup_is_recreated_from_valid_primary(self):
        self.store.read()
        self.store.save(0, [item()])
        self.store.backup_path.unlink()
        self.store.read()
        self.assertEqual(self.store.path.read_bytes(), self.store.backup_path.read_bytes())
    def test_restore_checks_backup_digest(self):
        self.store.read()
        digest = self.store.backup_info()['backup']['digest']
        self.store.save(0, [item()])
        with self.assertRaises(module.StoreError): self.store.restore(1, digest)

class RangeTests(unittest.TestCase):
    def test_legacy_single_date_gets_same_start_and_end(self):
        task = module.validate_tasks([item()])[0]
        self.assertEqual(task['startDate'], '2026-12-02')
        self.assertEqual(task['endDate'], '2026-12-02')
    def test_multi_day_may_end_at_an_earlier_clock_time(self):
        task = {**item(), 'startDate': '2026-12-02', 'endDate': '2026-12-04', 'start': '18:00', 'end': '09:00'}
        self.assertEqual(module.validate_tasks([task])[0]['endDate'], '2026-12-04')
    def test_clock_times_can_be_blank_or_individually_specified(self):
        for start,end in [('', ''), ('09:30',''), ('','18:00')]:
            result=module.validate_tasks([{**item(), 'start':start,'end':end}])[0]
            self.assertEqual((result['start'],result['end']),(start,end))
        for invalid in ['9:00','25:00',False,123]:
            with self.assertRaises(module.StoreError):module.validate_tasks([{**item(),'start':invalid}])
    def test_date_only_plan_and_backup_roundtrip(self):
        with tempfile.TemporaryDirectory() as directory:
            store=module.PlanStore(directory);store.read()
            store.save(0,[{**item(),'start':'','end':''}])
            result=module.PlanStore(directory).read()['tasks'][0]
            self.assertEqual((result['start'],result['end']),('',''))
            backup=module.decode_document(store.backup_path.read_bytes())
            self.assertEqual(backup['tasks'][0]['end'],'')
    def test_reversed_dates_and_same_day_reversed_times_are_rejected(self):
        with self.assertRaises(module.StoreError):
            module.validate_tasks([{**item(), 'startDate': '2026-12-04', 'endDate': '2026-12-02'}])
        with self.assertRaises(module.StoreError):
            module.validate_tasks([{**item(), 'end': '08:00'}])
    def test_file_and_unique_backup_keep_date_range(self):
        with tempfile.TemporaryDirectory() as directory:
            store=module.PlanStore(directory);store.read()
            task={**item(), 'startDate':'2026-12-02', 'endDate':'2026-12-07'}
            store.save(0,[task])
            self.assertEqual(module.PlanStore(directory).read()['tasks'][0]['endDate'],'2026-12-07')
            backup=module.decode_document(store.backup_path.read_bytes())
            self.assertEqual(backup['tasks'][0]['startDate'],'2026-12-02')
            self.assertEqual(len(list(Path(directory).rglob('*.json'))),2)

class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.server = module.make_server(0, cls.temp.name)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = 'http://127.0.0.1:' + str(cls.server.server_address[1])
        cls.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.server.server_close(); cls.thread.join(); cls.temp.cleanup()
    def request(self, path, method='GET', value=None, origin=None, host=None, client='7'):
        headers = {'Content-Type': 'application/json', 'X-Youxu-Client': client}
        if method != 'GET': headers['Origin'] = origin or self.origin
        if host: headers['Host'] = host
        req = urllib.request.Request(self.origin + path, data=None if value is None else json.dumps(value).encode(), headers=headers, method=method)
        try: response = self.opener.open(req)
        except urllib.error.HTTPError as error: response = error
        raw = response.read()
        try: raw = json.loads(raw)
        except ValueError: pass
        return response.status, raw
    def test_read_save_backup_and_untrusted_origin_rejection(self):
        self.assertEqual(self.request('/api/health')[1]['app'], module.APP_ID)
        initial = self.request('/api/plan')[1]
        status, saved = self.request('/api/plan', 'PUT', {'baseRevision': initial['revision'], 'tasks': [item()]})
        self.assertEqual(status, 200)
        self.assertEqual(self.request('/api/plan')[1]['revision'], saved['revision'])
        self.assertEqual(self.request('/api/backup-download')[1]['tasks'][0]['title'], item()['title'])
        self.assertEqual(self.request('/api/plan', 'PUT', {'baseRevision': saved['revision'], 'tasks': []}, 'https://other.example')[0], 403)
        self.assertEqual(self.request('/api/plan', host='attacker.example')[0], 403)
        self.assertEqual(self.request('/')[0], 200)
    def test_notes_api_export_and_old_client_protection(self):
        initial=self.request('/api/plan')[1];notes={'2026-12-18':'HTTP 自动保存感想'}
        status,saved=self.request('/api/plan','PUT',{'baseRevision':initial['revision'],'tasks':[item()],'dailyNotes':notes})
        self.assertEqual(status,200);self.assertEqual(self.request('/api/plan')[1]['dailyNotes'],notes)
        self.assertEqual(self.request('/api/backup-download')[1]['dailyNotes'],notes)
        self.assertEqual(self.request('/api/plan','PUT',{'baseRevision':saved['revision'],'tasks':[]},client='6')[0],426)
        self.assertEqual(self.request('/api/plan')[1]['dailyNotes'],notes)
    def test_old_text_only_client_cannot_strip_saved_images(self):
        initial=self.request('/api/plan')[1]
        task=item();task['notes']='必须保留的备注';task['todos'][0].update(images=[image()],startDate=task['date'],start='10:00',end='11:00')
        status,saved=self.request('/api/plan','PUT',{'baseRevision':initial['revision'],'tasks':[task]})
        self.assertEqual(status,200)
        for old_client in ['3','4','5','6']:
            self.assertEqual(self.request('/api/plan','PUT',{'baseRevision':saved['revision'],'tasks':[item()]},client=old_client)[0],426)
        self.assertEqual(self.request('/api/plan')[1]['tasks'][0]['notes'],'必须保留的备注')
        self.assertEqual(self.request('/api/plan')[1]['tasks'][0]['todos'][0]['startDate'],task['date'])
        self.assertEqual(self.request('/api/plan')[1]['tasks'][0]['todos'][0]['images'],[image()])

if __name__ == '__main__': unittest.main(verbosity=2)
