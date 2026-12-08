#include "batcher.h"

namespace {

Sample toSample(const Ld2450Frame& f) {
  Sample s;
  for (uint8_t i = 0; i < 3; i++) {
    const Ld2450Target& t = f.targets[i];
    if (!t.valid) continue;
    s.t[s.count++] = {t.x_mm, t.y_mm, t.speed_cm_s};
  }
  return s;
}

bool hasTargets(const Batch& b) {
  for (uint8_t i = 0; i < b.n; i++) if (b.s[i].count > 0) return true;
  return false;
}

}  // namespace

void Batcher::addSample(uint64_t epochMs, const Ld2450Frame& f) {
  Sample s = toSample(f);
  bool has = s.count > 0;

  if (!active_) {
    for (uint8_t i = 0; i + 1 < kStartSamples; i++) {
      pre_[i] = pre_[i + 1];
      preMs_[i] = preMs_[i + 1];
    }
    pre_[kStartSamples - 1] = s;
    preMs_[kStartSamples - 1] = epochMs;
    streak_ = has ? streak_ + 1 : 0;
    if (streak_ >= kStartSamples) {
      active_ = true;
      emptyStreak_ = 0;
      current_ = Batch();
      for (uint8_t i = 0; i < kStartSamples; i++) appendToCurrent(preMs_[i], pre_[i]);
      closeCurrent();
    }
    return;
  }

  emptyStreak_ = has ? 0 : emptyStreak_ + 1;
  appendToCurrent(epochMs, s);
  if (current_.n >= kBatchSamples) closeCurrent();
  if (emptyStreak_ >= kEndSamples) {
    closeCurrent();
    active_ = false;
    streak_ = 0;
  }
}

void Batcher::appendToCurrent(uint64_t epochMs, const Sample& s) {
  if (current_.n == 0) current_.startMs = epochMs;
  Sample copy = s;
  copy.tOffsetMs = (uint16_t)(epochMs - current_.startMs);
  current_.s[current_.n++] = copy;
}

void Batcher::closeCurrent() {
  if (current_.n > 0 && hasTargets(current_)) push(current_);
  current_ = Batch();
}

void Batcher::push(const Batch& b) {
  if (count_ == kQueueCapacity) {
    head_ = (head_ + 1) % kQueueCapacity;  // wypada najstarsza
    count_--;
    dropped_++;
  }
  queue_[(head_ + count_) % kQueueCapacity] = b;
  count_++;
}

void Batcher::pop() {
  if (count_ == 0) return;
  head_ = (head_ + 1) % kQueueCapacity;
  count_--;
}
