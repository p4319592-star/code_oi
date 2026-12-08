"""
Local development server for Belagavi Open-World Prototype.
Runs on 0.0.0.0 so you can test on desktop and on your mobile phone over Wi-Fi.
"""
import http.server
import socket
import socketserver
import webbrowser

PORT = 8000


def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Enable CORS and caching headers for smooth asset loading
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()


def run():
    ip = get_local_ip()
    handler = Handler

    # Try binding to PORT or fallback if in use
    global PORT
    for attempt in range(5):
        try:
            with socketserver.TCPServer(("", PORT), handler) as httpd:
                print("=" * 60)
                print("  🚗 BELAGAVI OPEN-WORLD GAME SERVER RUNNING")
                print("=" * 60)
                print(f"  • On PC/Laptop browser:  http://localhost:{PORT}")
                print(f"  • On Mobile (Same Wi-Fi): http://{ip}:{PORT}")
                print("=" * 60)
                print("  Press Ctrl+C to stop the server.\n")
                try:
                    httpd.serve_forever()
                except KeyboardInterrupt:
                    print("\nServer stopped.")
                    break
            break
        except OSError:
            PORT += 1


if __name__ == "__main__":
    run()
