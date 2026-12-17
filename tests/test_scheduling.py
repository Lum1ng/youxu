import copy
import json
import tempfile
import unittest
from test_server import module, item, image

class SchedulingTests(unittest.TestCase):
    def plan(self):
        task=item();task.update(startDate='2026-12-15',endDate='2026-12-18',notes='背景说明\n第二行',start='',end='')
        task['todos'][0].update(startDate='2026-12-16',start='10:00',end='11:30',images=[image()])
        return task
    def test_notes_schedule_images_roundtrip_and_latest_backup_restore(self):
        with tempfile.TemporaryDirectory() as folder:
            store=module.PlanStore(folder);store.read();saved=store.save(0,[self.plan()]);task=saved['tasks'][0]
            self.assertEqual(task['notes'],'背景说明\n第二行');self.assertEqual(task['todos'][0]['endDate'],'2026-12-16')
            self.assertEqual(module.PlanStore(folder).read(),saved)
            self.assertEqual(json.loads(store.backup_path.read_text())['tasks'],saved['tasks'])
            digest=store.backup_info()['backup']['digest'];store.path.write_text('{broken')
            self.assertEqual(store.restore(None,digest)['tasks'],saved['tasks'])
    def test_invalid_schedule_or_notes_cannot_overwrite_saved_data(self):
        with tempfile.TemporaryDirectory() as folder:
            store=module.PlanStore(folder);store.read();before=store.path.read_bytes()
            for change in [{'startDate':'2026-12-14'},{'endDate':'2026-12-19'},{'startDate':'2026-02-30'},{'end':'09:00'},{'start':'24:00'},{'startDate':''}]:
                task=self.plan();task['todos'][0].update(change)
                with self.assertRaises(module.StoreError):store.save(0,[task])
            for notes in [123,'x'*4001]:
                task=self.plan();task['notes']=notes
                with self.assertRaises(module.StoreError):store.save(0,[task])
            self.assertEqual(store.path.read_bytes(),before)
    def test_date_only_multiday_partial_clocks_and_legacy_are_supported(self):
        task=self.plan();task['todos'][0].update(start='',end='')
        self.assertEqual(module.validate_tasks([task])[0]['todos'][0]['start'],'')
        task['todos'][0].update(endDate='2026-12-17',start='18:00',end='08:00')
        self.assertEqual(module.validate_tasks([task])[0]['todos'][0]['end'],'08:00')
        old=module.validate_tasks([item()])[0]
        self.assertNotIn('notes',old);self.assertNotIn('startDate',old['todos'][0])

class ExpandedRangeTests(unittest.TestCase):
    def test_extended_parent_and_rescheduled_step_are_saved_together_in_primary_and_latest_backup(self):
        with tempfile.TemporaryDirectory() as folder:
            store=module.PlanStore(folder);store.read()
            task=item();task.update(date='2026-12-14',startDate='2026-12-14',endDate='2026-12-16',start='',end='')
            task['todos'][0].update(startDate='2026-12-16',endDate='2026-12-16',start='',end='',images=[image()])
            first=store.save(0,[task]);task['endDate']='2026-12-17';task['todos'][0].update(startDate='2026-12-17',endDate='2026-12-17')
            saved=store.save(first['revision'],[task]);loaded=module.PlanStore(folder).read()
            self.assertEqual(loaded,saved);self.assertEqual(loaded['tasks'][0]['startDate'],'2026-12-14');self.assertEqual(loaded['tasks'][0]['endDate'],'2026-12-17');self.assertEqual(loaded['tasks'][0]['todos'][0]['startDate'],'2026-12-17')
            self.assertEqual(store.path.read_bytes(),store.backup_path.read_bytes());self.assertEqual(loaded['tasks'][0]['todos'][0]['images'],[image()]);self.assertEqual(len(list(store.directory.rglob('*.json'))),2)
