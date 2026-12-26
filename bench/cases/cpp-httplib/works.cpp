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
    Site site; auto c = client(site.port);
    auto is = [&](const httplib::Result &r, const std::string &want) { std::lock_guard<std::mutex> g(site.m); check(r && r->status == 200 && !site.seen.empty() && site.seen.back() == want, want); };
    is(c.Get("/"), "GET / "); is(c.Get("/a/b?x=1&y=two%20words"), "GET /a/b x=1 y=two words "); is(c.Post("/form", "hello=1", "text/plain"), "POST /form hello=1");
    is(c.Put("/p", "z", "text/plain"), "PUT /p z"); is(c.Delete("/p"), "DELETE /p "); is(c.Options("/p"), "OPTIONS /p ");
    is(c.Get("/with space"), "GET /with space ");
    httplib::Request q; q.method = "PATCH"; q.path = "/own"; q.body = "b"; is(c.send(q), "PATCH /own b");
    { auto h = c.open_stream("GET", "/s"); check(h.is_valid(), "reading as a stream"); }
    // A method this server doesn't know still has to be sent. The server answers it, so there is a response.
    httplib::Request e; e.method = "M-SEARCH"; e.path = "/"; auto r = c.send(e); check(bool(r), "a less common method is still sent");
    c.set_path_encode(false); is(c.Get("/raw/%41?q=a+b"), "GET /raw/A q=a b ");
    return bad != 0;
}
