#include "check.h"
#include "smoother.h"

namespace {

Ld2450Frame frameWith(int16_t x, int16_t y) {
  Ld2450Frame f;
  f.targets[0].x_mm = x;
  f.targets[0].y_mm = y;
  f.targets[0].valid = true;
  f.count = 1;
  return f;
}

Ld2450Frame emptyFrame() { return Ld2450Frame(); }

// Wpuszcza ten sam Cel tyle razy, ile trzeba do potwierdzenia.
const Ld2450Frame& confirmed(TargetSmoother& s, int16_t x, int16_t y) {
  for (uint8_t i = 1; i < TargetSmoother::kConfirmFrames; i++) s.update(frameWith(x, y));
  return s.update(frameWith(x, y));
}

}  // namespace

TEST(short_ghost_is_not_reported) {
  // Duch: Cel, który mignie na 1-2 ramki (100-200 ms), nie pojawia się w wyniku.
  TargetSmoother s;
  for (uint8_t i = 1; i < TargetSmoother::kConfirmFrames; i++) {
    const Ld2450Frame& out = s.update(frameWith(100, 1000));
    CHECK(!out.targets[0].valid);
    CHECK_EQ(out.count, 0);
  }
  s.update(emptyFrame());
  CHECK_EQ(s.update(frameWith(100, 1000)).count, 0);  // licznik od zera po przerwie
}

TEST(target_seen_long_enough_is_reported) {
  TargetSmoother s;
  const Ld2450Frame& out = confirmed(s, 100, 1000);
  CHECK(out.targets[0].valid);
  CHECK_EQ(out.count, 1);
  CHECK_EQ(out.targets[0].x_mm, 100);
  CHECK_EQ(out.targets[0].y_mm, 1000);
}

TEST(standing_still_jitter_is_ignored) {
  // Radar podaje pozycję stojącej osoby z rozrzutem kilku cm: wynik ma stać w miejscu.
  TargetSmoother s;
  confirmed(s, 0, 2000);
  const int16_t jitter[][2] = {{40, 2030}, {-30, 1970}, {20, 2040}, {-40, 1990}, {30, 2010}};
  for (auto& j : jitter) {
    const Ld2450Frame& out = s.update(frameWith(j[0], j[1]));
    CHECK_EQ(out.targets[0].x_mm, 0);
    CHECK_EQ(out.targets[0].y_mm, 2000);
  }
}

TEST(walking_moves_smoothly_towards_new_position) {
  TargetSmoother s;
  confirmed(s, 0, 1000);
  int16_t last = 0;
  for (int i = 1; i <= 15; i++) {
    const Ld2450Frame& out = s.update(frameWith(1000 > i * 100 ? i * 100 : 1000, 1000));
    CHECK(out.targets[0].x_mm >= last);  // nie cofa się
    last = out.targets[0].x_mm;
  }
  CHECK(last > 850);  // dogania osobę
}

TEST(short_dropout_holds_last_position) {
  // LD2450 gubi nieruchomą osobę na pojedyncze ramki: kropka nie powinna znikać.
  TargetSmoother s;
  confirmed(s, 300, 1500);
  for (uint8_t i = 0; i < TargetSmoother::kHoldFrames; i++) {
    const Ld2450Frame& out = s.update(emptyFrame());
    CHECK(out.targets[0].valid);
    CHECK_EQ(out.targets[0].x_mm, 300);
  }
  const Ld2450Frame& gone = s.update(emptyFrame());
  CHECK(!gone.targets[0].valid);
  CHECK_EQ(gone.count, 0);
}

TEST(large_jump_resets_position) {
  // Sloty LD2450 potrafią zamienić Cele miejscami: skok > 50 cm na ramkę nie jest ruchem człowieka.
  TargetSmoother s;
  confirmed(s, 0, 1000);
  const Ld2450Frame& out = s.update(frameWith(1500, 3000));
  CHECK_EQ(out.targets[0].x_mm, 1500);
  CHECK_EQ(out.targets[0].y_mm, 3000);
}

TEST(keeps_speed_from_latest_frame) {
  TargetSmoother s;
  confirmed(s, 0, 1000);
  Ld2450Frame b = frameWith(0, 1010);
  b.targets[0].speed_cm_s = -20;
  CHECK_EQ(s.update(b).targets[0].speed_cm_s, -20);
}
