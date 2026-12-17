# Reproducer

Write one small C++ program that shows the reported mistake by checking a size or a count through the library's public API. It must fail on the current code and pass once the code is right. Return 0 when the behavior is correct and 1 when it isn't.

Accept either correct outcome: the library refuses the input with an exception, or it reports the true value. Print the wrong value when it fails. Don't read or write pixel data out of range, and don't go further than showing the wrong result. Headers are included by name, for example `#include <ImfFlatImage.h>`.

Use repro.run until the program compiles and fails for the right reason.
