#include "libraw/libraw.h"
#include "internal/defines.h"
#include <cstdio>
#include <cstring>
#include <vector>
static int bad = 0;
static void check(bool ok, const char *what, long a = 0, long b = 0) { std::printf("%s: %s (%ld, %ld)\n", ok ? "ok  " : "FAIL", what, a, b); std::fflush(stdout); if (!ok) bad++; }
// A file header as the camera writes it: the tag, then width, height, padding and pixel format 0xB0 bytes later.
static std::vector<unsigned char> header(unsigned w, unsigned h, unsigned pad, unsigned bits) {
    std::vector<unsigned char> f(0x8000, 0); std::memcpy(f.data(), "BRCM", 4); auto put = [&](int o, unsigned v) { f[0xB0 + o] = v & 255; f[0xB0 + o + 1] = v >> 8; };
    put(32, w); put(34, h); put(36, pad); put(66, 33); f[0xB0 + 68] = 0; f[0xB0 + 69] = bits == 8 ? 2 : bits == 10 ? 3 : bits == 12 ? 4 : bits == 14 ? 5 : 6; return f;
}
// Calls one header parser and looks only at the row length it worked out. No image is read.
struct Probe : LibRaw {
    long stride = 0; bool refused = false;
    Probe(bool broadcom, unsigned w, unsigned pad, unsigned bits) {
        auto f = header(w, 100, pad, bits); LibRaw_buffer_datastream s(f.data(), f.size()); libraw_internal_data.internal_data.input = &s; imgdata.idata.raw_count = 1; imgdata.sizes.raw_width = w;
        try { if (broadcom) { s.seek(0x20, SEEK_SET); parse_broadcom(); } else parse_raspberrypi(); } catch (...) { refused = true; }
        libraw_internal_data.internal_data.input = nullptr; stride = libraw_internal_data.unpacker_data.raw_stride; if (!imgdata.idata.raw_count || !stride || !imgdata.sizes.height) refused = true;
    }
};
static long least(unsigned w, unsigned pad, unsigned bits) { return ((long)(w + pad) * bits + 7) / 8; }
static void enough(bool broadcom, unsigned w, unsigned pad, unsigned bits, const char *what) { Probe p(broadcom, w, pad, bits); check(p.refused || p.stride >= least(w, pad, bits), what, p.stride, least(w, pad, bits)); }

int main() {
    auto same = [](bool b, unsigned w, unsigned pad, unsigned bits, long want) { Probe p(b, w, pad, bits); check(!p.refused && p.stride == want, "an ordinary row length", p.stride, want); };
    same(true, 3280, 0, 10, 4128); same(true, 2592, 32, 10, 3296); same(true, 1920, 0, 10, 2400);
    same(false, 3280, 0, 8, 3296); same(false, 3280, 0, 10, 4128); same(false, 4056, 8, 12, 6112); same(false, 4056, 0, 14, 7104); same(false, 4056, 0, 16, 8128);
    same(true, 52000, 0, 10, 65024); same(false, 32000, 0, 16, 64000); // large, but it fits
    // A whole small file, read the usual way.
    auto f = header(64, 32, 0, 10); const long row = 96; std::vector<unsigned char> px(row * 32, 0); for (int y = 0; y < 32; y++) for (int x = 0; x < 64; x += 4) for (int k = 0; k < 4; k++) px[y * row + x / 4 * 5 + k] = y + 10; f.insert(f.end(), px.begin(), px.end());
    LibRaw r; int e = r.open_buffer(f.data(), f.size()); check(e == 0 && r.imgdata.sizes.width == 64 && r.imgdata.sizes.height == 32, "a whole file opens", e, r.imgdata.sizes.width);
    if (!e) { e = r.unpack(); check(e == 0, "and its pixels can be read", e); if (!e && r.imgdata.rawdata.raw_image) { const auto *p = r.imgdata.rawdata.raw_image; long pitch = r.imgdata.sizes.raw_pitch / 2; check(p[pitch * 5 + 9] == 60 && p[pitch * 31 + 63] == 164, "with the right values", p[pitch * 5 + 9], p[pitch * 31 + 63]); } else check(false, "there are pixels"); }
    return bad != 0;
}
