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

int main() {
    const Kind kinds[] = {{"WAV PCM", SF_FORMAT_WAV | SF_FORMAT_PCM_16, 2}, {"W64 PCM", SF_FORMAT_W64 | SF_FORMAT_PCM_16, 2}, {"RF64 PCM", SF_FORMAT_RF64 | SF_FORMAT_PCM_16, 2}, {"WAV IMA ADPCM", SF_FORMAT_WAV | SF_FORMAT_IMA_ADPCM, 2}, {"WAV MS ADPCM", SF_FORMAT_WAV | SF_FORMAT_MS_ADPCM, 2}, {"W64 IMA ADPCM", SF_FORMAT_W64 | SF_FORMAT_IMA_ADPCM, 2}, {"W64 MS ADPCM", SF_FORMAT_W64 | SF_FORMAT_MS_ADPCM, 2}};
    for (const Kind &k : kinds) large(k, 1500000000); check(true, "finished"); return bad != 0;
}
