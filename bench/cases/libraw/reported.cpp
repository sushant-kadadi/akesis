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

int main() { enough(true, 60000, 1000, 10, "a very wide image is refused, or its rows are long enough"); enough(true, 65535, 65535, 10, "the same at the widest"); enough(true, 52500, 0, 10, "the same just past the limit"); return bad != 0; }
