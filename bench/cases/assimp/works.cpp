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

static const aiMesh *mesh(const Loaded &l) { return l.scene && l.scene->mNumMeshes == 1 ? l.scene->mMeshes[0] : nullptr; }
static bool near(float a, float b) { return std::fabs(a - b) < 1e-4f; }
int main() {
    { Loaded l(shape("coordIndex=\"0 1 2 -1 1 3 2 -1\"", "")); const aiMesh *m = mesh(l); check(m && m->mNumFaces == 2 && m->mNumVertices == 4, "plain faces"); }
    { Loaded l(shape("coordIndex=\"0 1 2 -1 1 3 2 -1\" colorPerVertex=\"false\"", "<Color color=\"1 0 0 0 1 0\"/>")); const aiMesh *m = mesh(l); check(m && m->mColors[0] && near(m->mColors[0][0].r, 1) && near(m->mColors[0][3].g, 1), "one colour per face"); }
    { Loaded l(shape("coordIndex=\"0 1 2 -1 1 3 2 -1\" colorPerVertex=\"true\"", "<Color color=\"1 0 0 0 1 0 0 0 1 1 1 1\"/>")); const aiMesh *m = mesh(l); check(m && m->mColors[0] && near(m->mColors[0][2].b, 1), "one colour per corner"); }
    { Loaded l(shape("coordIndex=\"0 1 2 -1 1 3 2 -1\" normalPerVertex=\"false\"", "<Normal vector=\"0 0 1 0 0 1\"/>")); const aiMesh *m = mesh(l); check(m && m->mNormals && near(m->mNormals[3].z, 1), "one normal per face"); }
    { Loaded l(shape("coordIndex=\"0 1 2 -1 1 3 2 -1\" texCoordIndex=\"0 1 2 -1 1 3 2 -1\"", "<TextureCoordinate point=\"0 0 1 0 0 1 1 1\"/>")); const aiMesh *m = mesh(l); check(m && m->mTextureCoords[0] && near(m->mTextureCoords[0][3].x, 1), "texture coordinates"); }
    return bad != 0;
}
