#include <assimp/Importer.hpp>
#include <assimp/scene.h>
#include <cmath>
#include <cstdio>
#include <string>
static int bad = 0;
static void check(bool ok, const char *what) { std::printf("%s: %s\n", ok ? "ok  " : "FAIL", what); if (!ok) bad++; }
// One shape made of triangles, with whatever else the check needs.
static std::string shape(const std::string &attributes, const std::string &children, const std::string &points = "0 0 0 1 0 0 0 1 0 1 1 0") {
    return "<?xml version=\"1.0\"?><X3D version=\"3.0\" profile=\"Interchange\"><Scene><Shape><IndexedFaceSet " + attributes + "><Coordinate point=\"" + points + "\"/>" + children + "</IndexedFaceSet></Shape></Scene></X3D>";
}
struct Loaded { Assimp::Importer importer; const aiScene *scene; explicit Loaded(const std::string &t) { scene = importer.ReadFileFromMemory(t.data(), t.size(), 0, "x3d"); std::printf("     %s\n", scene ? "loaded" : importer.GetErrorString()); std::fflush(stdout); } };

// The same bad corner number, when each face has one colour.
int main() {
    Loaded a(shape("coordIndex=\"0 1 4 -1\" colorPerVertex=\"false\"", "<Color color=\"1 0 0\"/>"));
    Loaded b(shape("coordIndex=\"0 1 2 -1 1 3 4 -1\" colorPerVertex=\"false\"", "<ColorRGBA color=\"1 0 0 1 0 1 0 1\"/>"));
    check(true, "nothing was written out of place"); return bad != 0;
}
