import importlib.util
from pathlib import Path
import signal
import tempfile
import unittest
import urllib.error
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('local_launcher',Path(__file__).parents[1]/'launcher.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

class LauncherTests(unittest.TestCase):
    def test_upgrade_refuses_unrelated_listener(self):
        with patch.object(module.subprocess,'check_output',side_effect=['12345\n','python3 /different/app.py\n',str(module.os.getuid())]),patch.object(module.os,'kill') as kill:
            with self.assertRaises(SystemExit): module.stop_previous_service({'app':'youxu-local-files-v1','version':1})
            kill.assert_not_called()
    def test_upgrade_stops_only_verified_owned_server(self):
        with patch.object(module.subprocess,'check_output',side_effect=['12345\n',str(module.ROOT/'server.py')+' --port 18765\n',str(module.os.getuid())]) as inspect,patch.object(module.os,'kill') as kill,patch.object(module,'health',side_effect=urllib.error.URLError('stopped')):
            module.stop_previous_service({'app':'youxu-local-files-v1','version':1})
            kill.assert_called_once_with(12345,signal.SIGTERM)
            self.assertEqual(inspect.call_args_list[1].kwargs['env']['LC_ALL'],'en_US.UTF-8')

    def test_existing_service_opens_chrome_without_starting_a_second_server(self):
        with tempfile.TemporaryDirectory() as directory,patch.object(module,'DATA',Path(directory)),patch.object(module.Path,'is_dir',return_value=True),patch.object(module,'health',return_value={'app':'youxu-local-files-v1','version':module.VERSION}),patch.object(module.subprocess,'Popen') as spawn,patch.object(module.subprocess,'run') as run:
            module.main()
            spawn.assert_not_called()
            run.assert_called_once_with(['open','-a','Google Chrome',module.URL],check=True)
    def test_missing_chrome_is_reported_before_starting_service(self):
        with patch.object(module.Path,'is_dir',return_value=False),patch.object(module.subprocess,'Popen') as spawn:
            with self.assertRaisesRegex(SystemExit,'Chrome'):module.main()
            spawn.assert_not_called()
