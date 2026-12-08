#!/usr/bin/env python3
"""리눅스에서 맥 설치 프로그램(.pkg)을 만든다.
하나의 설치 파일 안에 애플 실리콘용·인텔용 앱이 모두 들어 있고, 설치할 때 맥 종류를 보고 맞는 쪽만 /Applications에 설치한다.
macOS Installer로 설치한 앱에는 '인터넷에서 받음' 표시가 붙지 않아 '손상되었습니다' 경고가 뜨지 않는다.

필요: mkbom (bomutils), cpio, gzip
사용: make_pkg.py <version> <arm64 .app 경로> <x64 .app 경로> <출력 .pkg>
"""
import hashlib, os, shutil, subprocess, sys, tempfile, time, zlib
from xml.sax.saxutils import escape

MKBOM = os.environ.get("MKBOM", "/tmp/bomutils/build/bin/mkbom")
APP_ID = os.environ.get("PKG_APP_ID", "kr.hyperstage.hyperstudio")
APP = os.environ.get("PKG_APP_NAME", "HyperFlow")          # 설치될 앱 이름 (HyperFlow / HyperFactory)
TITLE = os.environ.get("PKG_TITLE", "하이퍼 플로우")


def sh(cmd, cwd=None):
    subprocess.run(cmd, cwd=cwd, shell=True, check=True)


def cpio_gz(src_dir, out):
    # odc 형식, 소유자 root:admin — pkgbuild와 같은 방식
    sh(f'find . | LC_ALL=C sort | cpio -o --quiet --format odc --owner 0:80 | gzip -9 -c > "{out}"', cwd=src_dir)


def dir_stats(root):
    n, kb = 0, 0
    for d, dirs, files in os.walk(root):
        n += len(dirs) + len(files)
        for f in files:
            p = os.path.join(d, f)
            if not os.path.islink(p):
                kb += (os.path.getsize(p) + 1023) // 1024
    return n, kb


def component(work, name, app, version, arch):
    """한 아키텍처용 구성 요소 패키지 (폴더) 를 만든다."""
    comp = os.path.join(work, name)
    root = os.path.join(work, "root-" + arch)
    scripts = os.path.join(work, "scripts-" + arch)
    os.makedirs(comp); os.makedirs(root); os.makedirs(scripts)
    sh(f'cp -a "{app}" "{root}/{APP}.app"')
    sh(f'chmod -R u+rwX,go+rX,go-w "{root}"')
    with open(os.path.join(scripts, "postinstall"), "w") as f:
        if APP == "HyperFlow":
            f.write('#!/bin/sh\n# 혹시 남아 있을 수 있는 다운로드 표시 제거\n/usr/bin/xattr -dr com.apple.quarantine "/Applications/HyperFlow.app" 2>/dev/null\n# 예전 이름 앱 정리 (설정·작업 폴더는 그대로)\nrm -rf "/Applications/HyperStudio.app" 2>/dev/null\n# 실행 중인 예전 버전을 닫아 새 버전이 바로 적용되게\n/usr/bin/pkill -x HyperStudio 2>/dev/null\n/usr/bin/pkill -x HyperFlow 2>/dev/null\nexit 0\n')
        else:
            f.write(f'#!/bin/sh\n/usr/bin/xattr -dr com.apple.quarantine "/Applications/{APP}.app" 2>/dev/null\n/usr/bin/pkill -x {APP} 2>/dev/null\nexit 0\n')
    os.chmod(os.path.join(scripts, "postinstall"), 0o755)
    cpio_gz(root, os.path.join(comp, "Payload"))
    cpio_gz(scripts, os.path.join(comp, "Scripts"))
    sh(f'"{MKBOM}" -u 0 -g 80 "{root}" "{os.path.join(comp, "Bom")}"')
    n, kb = dir_stats(root)
    pid = f"{APP_ID}.{arch}"
    with open(os.path.join(comp, "PackageInfo"), "w") as f:
        f.write(f'<?xml version="1.0" encoding="utf-8"?>\n'
                f'<pkg-info overwrite-permissions="true" relocatable="false" identifier="{pid}" postinstall-action="none" version="{version}" format-version="2" generator-version="hyperstudio" install-location="/Applications" auth="root">\n'
                f'  <payload numberOfFiles="{n}" installKBytes="{kb}"/>\n'
                f'  <scripts><postinstall file="./postinstall"/></scripts>\n'
                f'</pkg-info>\n')
    return pid, kb


def distribution(version, parts):
    refs = "".join(f'  <pkg-ref id="{pid}" version="{version}" onConclusion="none" installKBytes="{kb}">#{name}</pkg-ref>\n' for name, pid, kb, _ in parts)
    choices = "".join(
        f'  <choice id="{pid}" visible="false" title="{APP}" start_selected="{cond}" enabled="false"><pkg-ref id="{pid}"/></choice>\n'
        for name, pid, kb, cond in parts)
    lines = "".join(f'      <line choice="{pid}"/>\n' for _, pid, _, _ in parts)
    return f'''<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>{escape(TITLE)} {escape(version)}</title>
  <organization>kr.hyperstage</organization>
  <options customize="never" require-scripts="false" hostArchitectures="x86_64,arm64" rootVolumeOnly="true"/>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <volume-check><allowed-os-versions><os-version min="11.0"/></allowed-os-versions></volume-check>
  <script>
    function isArm() {{ try {{ return system.sysctl('hw.optional.arm64') == 1; }} catch (e) {{ return false; }} }}
  </script>
  <choices-outline>
    <line choice="default">
{lines}    </line>
  </choices-outline>
  <choice id="default"/>
{choices}{refs}</installer-gui-script>
'''


class Xar:
    """xar 아카이브 (macOS flat package 형식) — 파일은 압축하지 않고 그대로 넣는다(Payload는 이미 gzip)."""

    def __init__(self):
        self.heap = [b"\0" * 20]  # 0번 자리는 TOC 체크섬
        self.off = 20
        self.next_id = 1

    def _add_data(self, data):
        off = self.off
        self.heap.append(data); self.off += len(data)
        h = hashlib.sha1(data).hexdigest()
        return (f'<data><length>{len(data)}</length><offset>{off}</offset><size>{len(data)}</size>'
                f'<encoding style="application/octet-stream"/>'
                f'<extracted-checksum style="sha1">{h}</extracted-checksum><archived-checksum style="sha1">{h}</archived-checksum></data>')

    def node(self, path, name):
        i = self.next_id; self.next_id += 1
        if os.path.isdir(path):
            kids = "".join(self.node(os.path.join(path, c), c) for c in sorted(os.listdir(path)))
            return f'<file id="{i}"><name>{escape(name)}</name><type>directory</type><mode>0755</mode><uid>0</uid><gid>80</gid>{kids}</file>'
        with open(path, "rb") as f:
            data = f.read()
        return f'<file id="{i}"><name>{escape(name)}</name><type>file</type><mode>0644</mode><uid>0</uid><gid>80</gid>{self._add_data(data)}</file>'

    def write(self, src_dir, out):
        files = "".join(self.node(os.path.join(src_dir, c), c) for c in sorted(os.listdir(src_dir)))
        ts = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
        toc = (f'<?xml version="1.0" encoding="UTF-8"?>\n<xar><toc><checksum style="sha1"><offset>0</offset><size>20</size></checksum>'
               f'<creation-time>{ts}</creation-time>{files}</toc></xar>').encode("utf-8")
        ztoc = zlib.compress(toc, 9)
        self.heap[0] = hashlib.sha1(ztoc).digest()
        hdr = b"xar!" + (28).to_bytes(2, "big") + (1).to_bytes(2, "big") + len(ztoc).to_bytes(8, "big") + len(toc).to_bytes(8, "big") + (1).to_bytes(4, "big")
        with open(out, "wb") as f:
            f.write(hdr); f.write(ztoc)
            for chunk in self.heap:
                f.write(chunk)


def main():
    version, arm_app, x64_app, out = sys.argv[1:5]
    work = tempfile.mkdtemp(prefix="hspkg-")
    try:
        flat = os.path.join(work, "flat"); os.makedirs(flat)
        parts = []
        single = arm_app == "-" or x64_app == "-"
        if arm_app != "-":
            pid, kb = component(flat, APP + "-arm64.pkg", arm_app, version, "arm64")
            parts.append((APP + "-arm64.pkg", pid, kb, "true" if single else "isArm()"))
        if x64_app != "-":
            pid, kb = component(flat, APP + "-x64.pkg", x64_app, version, "x64")
            parts.append((APP + "-x64.pkg", pid, kb, "true" if single else "!isArm()"))
        # 작업용 root/scripts 폴더는 flat 안에 들어가면 안 된다
        for d in os.listdir(flat):
            if d.startswith(("root-", "scripts-")):
                shutil.rmtree(os.path.join(flat, d))
        with open(os.path.join(flat, "Distribution"), "w") as f:
            f.write(distribution(version, parts))
        Xar().write(flat, out)
        print("OK", out, os.path.getsize(out))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
