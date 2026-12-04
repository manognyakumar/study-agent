"""Local static server for testing. Same as `python3 -m http.server`, but with a larger
connection queue so parallel Playwright workers don't get ERR_CONNECTION_RESET."""
import http.server, sys

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
http.server.test(HandlerClass=http.server.SimpleHTTPRequestHandler, ServerClass=Server, port=port, bind='127.0.0.1')
