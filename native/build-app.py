#!/usr/bin/env python3
"""Build and install a local native launcher; this script never opens the UI."""
import json
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = Path.home() / 'Desktop' / '有序.app'
BUNDLE_ID = 'local.youxu.timeplanner'

def run(*command):
    subprocess.run(list(map(str,command)),check=True)

def main():
    if DESTINATION.exists():
        raise SystemExit('桌面已有「有序.app」，为避免覆盖，未继续安装。')
    with tempfile.TemporaryDirectory(prefix='youxu-native-build-') as directory:
        temp=Path(directory)
        app=temp/'有序.app'
        contents=app/'Contents'
        macos=contents/'MacOS'
        resources=contents/'Resources'
        program=resources/'program'
        macos.mkdir(parents=True)
        program.mkdir(parents=True)
        for file in ['server.py','launcher.py']:
            shutil.copy2(ROOT/file,program/file)
        shutil.copytree(ROOT/'web',program/'web')
        info={
          'CFBundleDevelopmentRegion':'zh_CN',
          'CFBundleExecutable':'Youxu',
          'CFBundleIdentifier':BUNDLE_ID,
          'CFBundleName':'有序',
          'CFBundleDisplayName':'有序',
          'CFBundlePackageType':'APPL',
          'CFBundleShortVersionString':'1.5.12',
          'CFBundleVersion':'4',
          'CFBundleIconFile':'AppIcon',
          'NSPrincipalClass':'NSApplication',
          'LSMinimumSystemVersion':'11.0',
          'LSUIElement':True,
          'NSHighResolutionCapable':True,
          'NSDocumentsFolderUsageDescription':'用于在本机保存计划和唯一一份最新版备份。',
        }
        (contents/'Info.plist').write_bytes(plistlib.dumps(info))
        run('/usr/bin/clang','-fobjc-arc','-O2','-arch','arm64','-arch','x86_64','-mmacosx-version-min=11.0','-framework','Cocoa',ROOT/'native/main.m','-o',macos/'Youxu')
        run('/usr/bin/clang','-fobjc-arc','-O2','-framework','Cocoa',ROOT/'native/make-icon.m','-o',temp/'make-icon')
        run(temp/'make-icon',temp/'AppIcon.iconset')
        run('/usr/bin/iconutil','-c','icns',temp/'AppIcon.iconset','-o',resources/'AppIcon.icns')
        run('/usr/bin/plutil','-lint',contents/'Info.plist')
        run('/usr/bin/codesign','--force','--sign','-','--identifier',BUNDLE_ID,app)
        run('/usr/bin/codesign','--verify','--strict',app)
        run(macos/'Youxu','--check')
        shutil.copytree(app,DESTINATION)
        run('/usr/bin/codesign','--verify','--strict',DESTINATION)
        run(DESTINATION/'Contents/MacOS/Youxu','--check')
    print(json.dumps({'installed':str(DESTINATION),'browser':'Google Chrome','dataDirectory':str(Path.home()/'Documents'/'有序时间管理数据')},ensure_ascii=False))

if __name__=='__main__':main()
