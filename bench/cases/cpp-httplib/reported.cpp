#include <httplib.h>
#include <atomic>
#include <cstdio>
#include <mutex>
#include <thread>
static int bad = 0;
static void check(bool ok, const std::string &what) { std::printf("%s: %s\n", ok ? "ok  " : "FAIL", what.c_str()); if (!ok) bad++; }
// Records what arrives. "X-Added" only ever arrives if text meant for the first line was sent as a header.
struct Site { httplib::Server s; std::thread t; int port; std::mutex m; std::vector<std::string> seen; std::atomic<int> added{0};
    void note(const httplib::Request &q, httplib::Response &r) { std::lock_guard<std::mutex> g(m); std::string p; for (auto &kv : q.params) p += " " + kv.first + "=" + kv.second; seen.push_back(q.method + " " + q.path + p + " " + q.body); r.set_content("hello", "text/plain"); }
    Site() { s.set_pre_routing_handler([this](const httplib::Request &q, httplib::Response &) { if (q.has_header("X-Added")) added++; return httplib::Server::HandlerResponse::Unhandled; });
        auto h = [this](const httplib::Request &q, httplib::Response &r) { note(q, r); }; s.Get(".*", h); s.Post(".*", h); s.Put(".*", h); s.Patch(".*", h); s.Delete(".*", h); s.Options(".*", h);
        port = s.bind_to_any_port("127.0.0.1"); t = std::thread([this] { s.listen_after_bind(); }); s.wait_until_ready(); }
    ~Site() { s.stop(); t.join(); } };
static httplib::Client client(int port) { httplib::Client c("127.0.0.1", port); c.set_connection_timeout(3); c.set_read_timeout(1); return c; }

int main() {
    Site site; auto c = client(site.port); c.set_path_encode(false);
    c.Get("/a HTTP/1.1\r\nX-Added: yes\r\nX-Rest: b"); check(site.added == 0, "a line break in the address didn't add a header");
    c.Post("/a HTTP/1.1\r\nX-Added: yes\r\nX-Rest: b", "body", "text/plain"); check(site.added == 0, "nor when sending data");
    return bad != 0;
}
