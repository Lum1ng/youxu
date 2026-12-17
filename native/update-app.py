#!/usr/bin/env python3
"""Update only this app's program resources; retain the installed bundle on failure."""
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[1]
DESTINATION=Path.home()/'Desktop'/'有序.app'
BUNDLE_ID='local.youxu.timeplanner'

def run(*args):subprocess.run(list(map(str,args)),check=True)

def main():
    info=plistlib.loads((DESTINATION/'Contents/Info.plist').read_bytes())
    if info.get('CFBundleIdentifier')!=BUNDLE_ID:raise SystemExit('目标不是有序应用，未进行更新。')
    with tempfile.TemporaryDirectory(prefix='.youxu-update-',dir=DESTINATION.parent) as folder:
        stage=Path(folder)/'有序.app';previous=Path(folder)/'previous.app'
        shutil.copytree(DESTINATION,stage)
        program=stage/'Contents/Resources/program'
        for file in ['server.py','launcher.py']:shutil.copy2(ROOT/file,program/file)
        shutil.copytree(ROOT/'web',program/'web',dirs_exist_ok=True)
        info['CFBundleShortVersionString']='1.5.12'
        info['CFBundleVersion']=str(max(4,int(info.get('CFBundleVersion','0'))+1))
        (stage/'Contents/Info.plist').write_bytes(plistlib.dumps(info))
        run('/usr/bin/codesign','--force','--sign','-','--identifier',BUNDLE_ID,stage)
        run('/usr/bin/codesign','--verify','--strict',stage)
        run(stage/'Contents/MacOS/Youxu','--check')
        os.replace(DESTINATION,previous)
        try:
            os.replace(stage,DESTINATION)
            run('/usr/bin/codesign','--verify','--strict',DESTINATION)
        except BaseException:
            if DESTINATION.exists():os.replace(DESTINATION,stage)
            os.replace(previous,DESTINATION)
            raise
    print('已更新桌面有序.app；数据目录与唯一最新版备份保持原位。')

if __name__=='__main__':main()
