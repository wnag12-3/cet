# -*- coding: utf-8 -*-
"""cet-free 本地预览服务器：支持 Range（听力音频可拖动进度）、禁缓存。

用法:
  python tools/serve.py                 # http://127.0.0.1:8765 ，根目录为 cet-free/
  python tools/serve.py --port 9000
  python tools/serve.py --root .        # 指定站点根目录

比 `python -m http.server` 多的两点:
  1. 支持单段 Range 请求（206 Partial Content + Accept-Ranges），浏览器才能拖动 <audio> 进度条；
  2. 多线程 + 全部响应 no-store，改完文件刷新即可看到。
"""
import argparse
import mimetypes
import os
import re
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
mimetypes.add_type('audio/mpeg', '.mp3')
mimetypes.add_type('audio/mp4', '.m4a')
mimetypes.add_type('application/json', '.json')
mimetypes.add_type('text/javascript', '.js')

_RANGE_RE = re.compile(r'^bytes=(\d*)-(\d*)$')


class _LimitedReader:
    """只允许读前 length 字节的文件包装，配合 do_GET 里 SimpleHTTPRequestHandler 的 copyfileobj。"""

    def __init__(self, f, length):
        self._f = f
        self._left = length

    def read(self, n=-1):
        if self._left <= 0:
            return b''
        if n is None or n < 0 or n > self._left:
            n = self._left
        data = self._f.read(n)
        self._left -= len(data)
        return data

    def close(self):
        self._f.close()


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'          # keep-alive，流式加载音频更稳
    server_version = 'CetFreeLocal/1.0'

    def end_headers(self):
        self.send_header('X-Served-By', 'CetFreeLocal')   # 供 start.bat 识别"是不是本站在运行"
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()

    def send_head(self):
        rng = self.headers.get('Range')
        path = self.translate_path(self.path)
        if not rng or not os.path.isfile(path):
            return super().send_head()
        try:
            size = os.path.getsize(path)
        except OSError:
            return super().send_head()
        m = _RANGE_RE.match(rng.strip())
        if not m or (not m.group(1) and not m.group(2)):
            return super().send_head()          # 不认识的 Range：忽略，返回整文件
        if m.group(1) == '':                    # bytes=-N：最后 N 字节
            n = int(m.group(2))
            start, end = max(0, size - n), size - 1
        else:
            start = int(m.group(1))
            end = int(m.group(2)) if m.group(2) else size - 1
            end = min(end, size - 1)
        if start >= size or start > end:
            self.send_response(416)
            self.send_header('Content-Range', 'bytes */%d' % size)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        try:
            f = open(path, 'rb')
            f.seek(start)
        except OSError:
            self.send_error(404, 'File not found')
            return None
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Range', 'bytes %d-%d/%d' % (start, end, size))
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Last-Modified', self.date_time_string(int(os.fstat(f.fileno()).st_mtime)))
        self.end_headers()
        return _LimitedReader(f, end - start + 1)


def main():
    ap = argparse.ArgumentParser(description='cet-free 本地静态服务器（支持 Range）')
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--bind', default='127.0.0.1')
    ap.add_argument('--root', default=ROOT)
    args = ap.parse_args()
    root = os.path.abspath(args.root)
    handler = partial(Handler, directory=root)
    try:
        httpd = ThreadingHTTPServer((args.bind, args.port), handler)
    except OSError as e:
        print('cannot listen on %s:%d (%s)' % (args.bind, args.port, e))
        print('port may be in use; try another one: --port %d' % (args.port + 1))
        sys.exit(1)
    print('cet-free local server: http://%s:%d/index.html  (root: %s)' % (args.bind, args.port, root))
    print('close this window or press Ctrl+C to stop')
    sys.stdout.flush()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == '__main__':
    main()
