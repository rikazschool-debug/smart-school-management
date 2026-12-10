"""Loopback-only API gateway for the isolated phase-seven acceptance stack."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import http.client
import sys

ROUTES = (("/auth/v1", 9999), ("/rest/v1", 3000), ("/storage/v1", 5000))
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade"}


class Handler(BaseHTTPRequestHandler):
    def proxy(self):
        route = next(((prefix, port) for prefix, port in ROUTES if self.path.startswith(prefix)), None)
        if route is None:
            self.send_error(404, "Unknown isolated API path")
            return
        prefix, port = route
        forwarded_path = self.path[len(prefix):] or "/"
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length else None
        headers = {key: value for key, value in self.headers.items() if key.lower() not in HOP and key.lower() != "host"}
        headers["Host"] = f"127.0.0.1:{port}"
        try:
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
            connection.request(self.command, forwarded_path, body=body, headers=headers)
            response = connection.getresponse()
            payload = response.read()
            self.send_response(response.status)
            for key, value in response.getheaders():
                if key.lower() not in HOP and key.lower() != "content-length" and not key.lower().startswith("access-control-"):
                    self.send_header(key, value)
            # The isolated app and official services deliberately use separate loopback ports.
            # Browser CORS is terminated here; authentication, JWT verification and RLS are unchanged.
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD")
            self.send_header("Access-Control-Allow-Headers", "authorization,x-client-info,apikey,content-type,x-supabase-api-version,prefer,accept-profile,content-profile,range")
            self.send_header("Access-Control-Expose-Headers", "content-range,x-content-range,content-profile")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(payload)
            connection.close()
        except OSError:
            self.send_error(502, "Isolated service unavailable")

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_HEAD = proxy

    def log_message(self, fmt, *args):
        sys.stderr.write("isolated-gateway " + (fmt % args) + "\n")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 54321), Handler)
    server.serve_forever()
