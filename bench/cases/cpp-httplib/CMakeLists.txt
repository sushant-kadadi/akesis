# Builds the project's own tests. A small stand-in replaces libcurl, so the few tests that need curl fail and don't count.
cmake_minimum_required(VERSION 3.22)
project(bench CXX)
set(CMAKE_CXX_STANDARD 17)
find_package(Threads REQUIRED)
file(WRITE ${CMAKE_BINARY_DIR}/stub/curl/curl.h [[#pragma once
typedef void CURL; struct curl_slist {}; enum { CURLE_OK = 0, CURLE_FAILED_INIT = 2 }; typedef int CURLcode; typedef long curl_off_t;
enum { CURLOPT_URL, CURLOPT_PORT, CURLOPT_POST, CURLOPT_HTTPHEADER, CURLOPT_READDATA, CURLOPT_READFUNCTION, CURLOPT_WRITEDATA, CURLOPT_WRITEFUNCTION, CURLOPT_USERAGENT, CURLINFO_RESPONSE_CODE, CURLINFO_SIZE_DOWNLOAD_T };
inline CURL *curl_easy_init() { return nullptr; } inline void curl_easy_cleanup(CURL *) {} inline CURLcode curl_easy_perform(CURL *) { return CURLE_FAILED_INIT; }
template <class... A> CURLcode curl_easy_setopt(A...) { return CURLE_FAILED_INIT; } template <class... A> CURLcode curl_easy_getinfo(A...) { return CURLE_FAILED_INIT; }
inline curl_slist *curl_slist_append(curl_slist *, const char *) { return nullptr; } inline void curl_slist_free_all(curl_slist *) {}
inline const char *curl_easy_strerror(CURLcode) { return "no curl"; }
]])
add_library(gtest STATIC ${SRC}/test/gtest/src/gtest-all.cc ${SRC}/test/gtest/src/gtest_main.cc)
target_include_directories(gtest PUBLIC ${SRC}/test/gtest ${SRC}/test/gtest/include ${SRC}/test)
add_executable(unit ${SRC}/test/test.cc ${SRC}/test/include_httplib.cc)
target_compile_options(unit PRIVATE -O0)
target_include_directories(unit PRIVATE ${SRC} ${CMAKE_BINARY_DIR}/stub)
target_link_libraries(unit gtest Threads::Threads)
add_executable(program program.cpp)
target_compile_options(program PRIVATE -O0)
target_include_directories(program PRIVATE ${SRC})
target_link_libraries(program Threads::Threads)
