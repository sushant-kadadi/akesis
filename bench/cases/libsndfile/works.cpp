#include <sndfile.h>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <unistd.h>
#include <vector>
static int bad = 0;
static void check(bool ok, const std::string &what) { std::printf("%s: %s\n", ok ? "ok  " : "FAIL", what.c_str()); std::fflush(stdout); if (!ok) bad++; }
static std::string path() { char n[] = "/tmp/ak-sound-XXXXXX"; int f = mkstemp(n); close(f); return n; }
struct Kind { const char *name; int format, channels; };
// Refusing the rate is fine. Working out a wrong number is not: the overflow checker reports it.
static void large(const Kind &k, int rate) { SF_INFO i{}; i.samplerate = rate; i.channels = k.channels; i.format = k.format; std::string p = path(); SNDFILE *f = sf_open(p.c_str(), SFM_WRITE, &i);
    if (f) { std::vector<short> d(4096 * k.channels, 100); sf_writef_short(f, d.data(), 4096); sf_close(f); } std::printf("     %s at %d: %s\n", k.name, rate, f ? "written" : "refused"); unlink(p.c_str()); }

static unsigned at(const std::string &p, long o) { unsigned char b[4] = {}; FILE *f = std::fopen(p.c_str(), "rb"); std::fseek(f, o, SEEK_SET); size_t n = std::fread(b, 1, 4, f); std::fclose(f); return n == 4 ? b[0] | b[1] << 8 | b[2] << 16 | (unsigned)b[3] << 24 : 0; }
int main() {
    struct Want { Kind k; int rate; unsigned byterate; }; // the byte rate each header carried before any change
    const Want all[] = {{{"WAV PCM", SF_FORMAT_WAV | SF_FORMAT_PCM_16, 2}, 44100, 176400}, {{"WAV PCM fast", SF_FORMAT_WAV | SF_FORMAT_PCM_24, 2}, 384000, 2304000}, {{"WAV IMA ADPCM", SF_FORMAT_WAV | SF_FORMAT_IMA_ADPCM, 2}, 44100, 0}, {{"WAV MS ADPCM", SF_FORMAT_WAV | SF_FORMAT_MS_ADPCM, 2}, 22050, 0},
        {{"WAV NMS ADPCM 16", SF_FORMAT_WAV | SF_FORMAT_NMS_ADPCM_16, 1}, 8000, 2100}, {{"WAV NMS ADPCM 32", SF_FORMAT_WAV | SF_FORMAT_NMS_ADPCM_32, 1}, 8000, 4100}, {{"W64 PCM", SF_FORMAT_W64 | SF_FORMAT_PCM_16, 2}, 48000, 0}, {{"W64 GSM 6.10", SF_FORMAT_W64 | SF_FORMAT_GSM610, 1}, 8000, 0}, {{"RF64 PCM", SF_FORMAT_RF64 | SF_FORMAT_PCM_16, 2}, 48000, 0}};
    for (const Want &w : all) { SF_INFO i{}; i.samplerate = w.rate; i.channels = w.k.channels; i.format = w.k.format; std::string p = path(); SNDFILE *f = sf_open(p.c_str(), SFM_WRITE, &i); std::vector<short> d(16000 * w.k.channels, 1000);
        sf_count_t n = f ? sf_writef_short(f, d.data(), 16000) : 0; if (f) sf_close(f); check(n == 16000, std::string(w.k.name) + " can be written");
        SF_INFO j{}; f = sf_open(p.c_str(), SFM_READ, &j); check(f && j.samplerate == w.rate && j.channels == w.k.channels && j.frames >= 16000, std::string(w.k.name) + " can be read back"); if (f) sf_close(f);
        if (w.byterate) { unsigned got = at(p, 28); std::printf("     byte rate %u\n", got); check(got == w.byterate, std::string(w.k.name) + " has the right byte rate"); } unlink(p.c_str()); }
    return bad != 0;
}
