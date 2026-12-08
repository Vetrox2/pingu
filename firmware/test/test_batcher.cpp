#include "check.h"
#include "batcher.h"

namespace {

const uint64_t T0 = 1796738400000ULL;  // 2026-12-08T14:00:00Z

Ld2450Frame withTarget(int16_t x = 100, int16_t y = 1500) {
  Ld2450Frame f;
  f.targets[0].x_mm = x;
  f.targets[0].y_mm = y;
  f.targets[0].speed_cm_s = 7;
  f.targets[0].valid = true;
  f.count = 1;
  return f;
}

Ld2450Frame empty() { return Ld2450Frame(); }

// dodaje n próbek co 500 ms, zwraca czas następnej
uint64_t feed(Batcher& b, uint64_t t, int n, const Ld2450Frame& f) {
  for (int i = 0; i < n; i++, t += 500) b.addSample(t, f);
  return t;
}

}  // namespace

TEST(stays_idle_without_targets) {
  Batcher b;
  feed(b, T0, 10, empty());
  CHECK(!b.active());
  CHECK_EQ(b.queued(), 0u);
}

TEST(flicker_shorter_than_one_second_does_not_start) {
  Batcher b;
  uint64_t t = feed(b, T0, 2, withTarget());
  t = feed(b, t, 1, empty());
  feed(b, t, 2, withTarget());
  CHECK(!b.active());
  CHECK_EQ(b.queued(), 0u);
}

TEST(first_batch_has_the_three_triggering_samples) {
  Batcher b;
  feed(b, T0, 3, withTarget());
  CHECK(b.active());
  CHECK_EQ(b.queued(), 1u);
  const Batch& first = b.front();
  CHECK_EQ(first.n, 3);
  CHECK(first.startMs == T0);
  CHECK_EQ(first.s[2].tOffsetMs, 1000);
  CHECK_EQ(first.s[0].count, 1);
  CHECK_EQ(first.s[0].t[0].y, 1500);
}

TEST(next_batches_have_five_samples) {
  Batcher b;
  uint64_t t = feed(b, T0, 3, withTarget());
  b.pop();
  feed(b, t, 5, withTarget());
  CHECK_EQ(b.queued(), 1u);
  CHECK_EQ(b.front().n, 5);
  CHECK(b.front().startMs == t);
  CHECK_EQ(b.front().s[4].tOffsetMs, 2000);
}

TEST(empty_samples_inside_session_are_kept) {
  Batcher b;
  uint64_t t = feed(b, T0, 3, withTarget());
  b.pop();
  t = feed(b, t, 2, empty());
  feed(b, t, 3, withTarget());
  CHECK_EQ(b.front().n, 5);
  CHECK_EQ(b.front().s[0].count, 0);
  CHECK_EQ(b.front().s[4].count, 1);
}

TEST(ten_seconds_of_silence_ends_session_and_flushes) {
  Batcher b;
  uint64_t t = feed(b, T0, 3, withTarget());
  b.pop();
  t = feed(b, t, 2, withTarget());          // otwarta paczka z 2 próbkami
  feed(b, t, 20, empty());                  // 10 s ciszy
  CHECK(!b.active());
  // paczki: 2 Cele + 3 puste (pełna), potem 5 pustych x3, potem reszta pustych odrzucona
  size_t n = b.queued();
  CHECK(n >= 1u);
  CHECK_EQ(b.front().s[0].count, 1);
}

TEST(trailing_empty_batches_are_not_sent) {
  Batcher b;
  uint64_t t = feed(b, T0, 3, withTarget());
  b.pop();
  feed(b, t, 20, empty());
  // same puste próbki nie niosą informacji: kolejka pusta
  CHECK_EQ(b.queued(), 0u);
}

TEST(queue_drops_oldest_when_full) {
  Batcher b;
  uint64_t t = feed(b, T0, 3, withTarget());
  for (size_t i = 0; i < Batcher::kQueueCapacity + 5; i++) t = feed(b, t, 5, withTarget());
  CHECK_EQ(b.queued(), Batcher::kQueueCapacity);
  CHECK(b.dropped() >= 6u);
}
