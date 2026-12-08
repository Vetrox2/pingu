// Minimalny framework testów na hoście (bez Arduino).
#pragma once
#include <cstdio>
#include <functional>
#include <vector>

struct TestCase { const char* name; std::function<void()> fn; };
inline std::vector<TestCase>& registry() { static std::vector<TestCase> r; return r; }
inline int& failures() { static int f = 0; return f; }

struct Registrar { Registrar(const char* n, std::function<void()> f) { registry().push_back({n, f}); } };
#define TEST(name) static void name(); static Registrar reg_##name(#name, name); static void name()

#define CHECK_EQ(actual, expected) do { \
  auto a_ = (actual); auto e_ = (expected); \
  if (!(a_ == e_)) { std::printf("  FAIL %s:%d: %s == %lld, oczekiwano %lld\n", __FILE__, __LINE__, #actual, (long long)a_, (long long)e_); failures()++; } \
} while (0)

#define CHECK(cond) do { if (!(cond)) { std::printf("  FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond); failures()++; } } while (0)
