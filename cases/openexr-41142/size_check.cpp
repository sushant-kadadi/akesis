// Akesis's own check for CVE-2026-41142. A channel must either refuse a huge image
// or report its true pixel count. It never reads or writes pixels.
#include <ImfFlatImage.h>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <new>
using namespace OPENEXR_IMF_NAMESPACE;
using namespace IMATH_NAMESPACE;
// A correct fix asks for 8 GB here. Refuse politely, the way a real machine short of memory would,
// so that asking for the right amount isn't mistaken for a crash.
void* operator new[] (std::size_t n)
{
    if (n > (std::size_t (1) << 30)) throw std::bad_alloc ();
    void* p = std::malloc (n ? n : 1);
    if (!p) throw std::bad_alloc ();
    return p;
}
void operator delete[] (void* p) noexcept { std::free (p); }
void operator delete[] (void* p, std::size_t) noexcept { std::free (p); }

int main ()
{
    const int side = 65536; // 2^16 by 2^16 is 2^32 pixels, which doesn't fit in 32 bits
    try
    {
        FlatImage image;
        image.insertChannel ("Y", HALF);
        image.resize (Box2i (V2i (0, 0), V2i (side - 1, side - 1)));
        const size_t got = image.level ().channel ("Y").numPixels ();
        if (got != (uint64_t) side * side)
        {
            std::cout << "WRONG SIZE: the channel says it holds " << got << " pixels, not 4294967296\n";
            return 1;
        }
    }
    catch (const std::exception& e) { std::cout << "refused: " << e.what () << "\n"; }
    std::cout << "ok\n";
    return 0;
}
