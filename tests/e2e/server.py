# Testserver für die E2E-Tests. Wie „python3 -m http.server“, aber mit größerer Warteschlange:
# mit der Vorgabe (5) wurden bei mehreren Browserfenstern Verbindungen zurückgesetzt.
import http.server, sys
class S(http.server.ThreadingHTTPServer):
    request_queue_size = 256
    daemon_threads = True
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
S(("127.0.0.1", 8770), H).serve_forever()
