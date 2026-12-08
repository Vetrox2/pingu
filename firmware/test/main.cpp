#include "check.h"

int main() {
  for (auto& t : registry()) {
    int before = failures();
    t.fn();
    std::printf("%s %s\n", failures() == before ? "ok  " : "FAIL", t.name);
  }
  std::printf("\n%zu testów, %d błędów\n", registry().size(), failures());
  return failures() == 0 ? 0 : 1;
}
